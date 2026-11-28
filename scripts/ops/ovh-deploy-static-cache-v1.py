#!/usr/bin/env python3
"""Safely add static-code revalidation and update the Service Worker in place."""
import json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

ROOT=Path("/home/ubuntu/neis-supabase")
BACKUPS=Path("/home/ubuntu/neis-backups")
FRONTENDS=Path("/home/ubuntu/neis-frontend/releases")
RUN_ID=os.environ.get("NEIS_PERF_RUN_ID","")
STAGE=BACKUPS/("static-cache-"+RUN_ID)
BACKUP=BACKUPS/("static-cache-release-"+RUN_ID)
SW_NAME="neis-pwa-sw.js"
MARKER="# NEIS_STATIC_CODE_REVALIDATION_V1"
DOCKER=["sudo","-n","/usr/bin/docker"]
phase="preflight"
caddy_path=None
worker_path=None
caddy_before=None
worker_before=None
caddy_changed=False
worker_changed=False
container_id=None
restart_count=None

def run(argv,timeout=35,check=True):
    result=subprocess.run(argv,capture_output=True,text=True,timeout=timeout,cwd=ROOT)
    if check and result.returncode:
        raise RuntimeError("COMMAND_FAILED_"+str(result.returncode)+"_"+(argv[3] if len(argv)>3 else "operation"))
    return result

def output(argv,timeout=25):
    return run(argv,timeout=timeout).stdout.strip()

def atomic_text(path,text,mode):
    path=Path(path)
    fd,tmp=tempfile.mkstemp(prefix="."+path.name+".neisperf-",dir=str(path.parent))
    try:
        with os.fdopen(fd,"w",encoding="utf-8",newline="") as stream:
            stream.write(text)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(tmp,mode)
        os.replace(tmp,path)
    finally:
        try:os.unlink(tmp)
        except FileNotFoundError:pass

def uncommented(line):
    quoted=False
    escaped=False
    out=[]
    for char in line:
        if escaped:
            out.append(char);escaped=False;continue
        if char=="\\" and quoted:
            out.append(char);escaped=True;continue
        if char=='"':
            quoted=not quoted
            out.append(char);continue
        if char=="#" and not quoted:
            break
        out.append(char)
    return "".join(out)

def brace_delta(line):
    line=uncommented(line)
    quoted=False
    escaped=False
    delta=0
    for char in line:
        if escaped:
            escaped=False;continue
        if char=="\\" and quoted:
            escaped=True;continue
        if char=='"':
            quoted=not quoted;continue
        if not quoted:
            if char=="{":delta+=1
            elif char=="}":delta-=1
    return delta

def public_site_blocks(text):
    lines=text.splitlines(keepends=True)
    starts=[]
    for index,line in enumerate(lines):
        visible=uncommented(line).strip()
        if "neiscircle.site" in visible and visible.endswith("{") and not visible.startswith("@"):
            starts.append(index)
    blocks=[]
    for start in starts:
        depth=0
        end=None
        for index in range(start,len(lines)):
            depth+=brace_delta(lines[index])
            if depth==0:
                end=index
                break
        if end is None:raise RuntimeError("CADDY_SITE_BLOCK_UNBALANCED")
        blocks.append((start,end))
    return lines,blocks

def validate_worker(new_text,old_text):
    required=(
      'const VERSION = "neis-pwa-ovh-v15"',
      'const STATIC_CACHE = "neis-static-ovh-v15"',
      'fetch(request, { cache: "no-cache" })',
      'pushsubscriptionchange',
      'notificationclick',
      'NEIS_PUSH_NOTIFICATION',
      'showNotification'
    )
    if any(token not in new_text for token in required):
        raise RuntimeError("SERVICE_WORKER_REQUIRED_BEHAVIOR_MISSING")
    if 'fetch(request, { cache: "no-store" })' in new_text:
        raise RuntimeError("SERVICE_WORKER_STILL_BYPASSES_HTTP_CACHE")
    if not old_text or 'const STATIC_CACHE = "neis-static-ovh-v15"' not in old_text:
        raise RuntimeError("ACTIVE_SERVICE_WORKER_VERSION_UNEXPECTED")
    if new_text.count("self.addEventListener(") < old_text.count("self.addEventListener("):
        raise RuntimeError("SERVICE_WORKER_EVENT_HANDLERS_REMOVED")

def get_release_and_caddy():
    inspected=run(DOCKER+["inspect","supabase-caddy"],timeout=18)
    if inspected.returncode:raise RuntimeError("CADDY_INSPECT_FAILED")
    info=json.loads(inspected.stdout)[0]
    mounts=info.get("Mounts",[])
    fronts=[Path(m["Source"]) for m in mounts if m.get("Destination")=="/srv/neis-circle" and m.get("Type")=="bind"]
    configs=[Path(m["Source"]) for m in mounts if m.get("Destination")=="/etc/caddy" and m.get("Type")=="bind"]
    if len(fronts)!=1 or len(configs)!=1:raise RuntimeError("CADDY_MOUNT_LAYOUT_UNEXPECTED")
    release=fronts[0]
    config_dir=configs[0]
    if not str(release).startswith(str(FRONTENDS)+"/") or not release.is_dir():
        raise RuntimeError("ACTIVE_FRONTEND_RELEASE_UNEXPECTED")
    caddyfile=config_dir/"Caddyfile"
    worker=release/SW_NAME
    if not caddyfile.is_file() or caddyfile.is_symlink() or not worker.is_file() or worker.is_symlink():
        raise RuntimeError("ACTIVE_CONFIG_OR_SERVICE_WORKER_UNEXPECTED")
    return info,caddyfile,worker

def build_caddy_text(original):
    if MARKER in original:
        if '@neisCodeAssets path *.js *.css' not in original or 'header @neisCodeAssets Cache-Control "no-cache"' not in original:
            raise RuntimeError("PARTIAL_EXISTING_CACHE_RULE")
        return original
    lines,blocks=public_site_blocks(original)
    if not blocks:raise RuntimeError("PUBLIC_CADDY_SITE_BLOCK_NOT_FOUND")
    for start,end in blocks:
        block="".join(lines[start:end+1])
        if not re.search(r"(?m)^\s*encode\b",block) or not re.search(r"(?m)^\s*file_server\b",block):
            raise RuntimeError("PUBLIC_CADDY_STATIC_HANDLER_SHAPE_UNEXPECTED")
        if "@neisCodeAssets" in block:
            raise RuntimeError("CADDY_MATCHER_NAME_ALREADY_USED")
    # Insert from bottom to top so original line indexes remain valid.
    for start,end in reversed(blocks):
        leading=re.match(r"^(\s*)",lines[start]).group(1)
        indent=leading+"    "
        addition=[
          indent+MARKER+"\n",
          indent+"@neisCodeAssets path *.js *.css\n",
          indent+'header @neisCodeAssets Cache-Control "no-cache"\n',
          "\n"
        ]
        lines[end:end]=addition
    updated="".join(lines)
    if updated.count(MARKER)!=len(blocks):
        raise RuntimeError("CADDY_CACHE_RULE_INSERT_COUNT_MISMATCH")
    return updated

def public_asset_url(html,asset):
    pattern=r'''(?:src|href)=["']([^"']*'''+re.escape(asset)+r'''(?:\?[^"']*)?)["']'''
    match=re.search(pattern,html,re.I)
    if not match:raise RuntimeError("PUBLIC_ASSET_REFERENCE_MISSING_"+asset.replace("/","_").replace(".","_"))
    from urllib.parse import urljoin
    return urljoin("https://neiscircle.site/",match.group(1))

def public_check(url,required_header=True):
    req=Request(url,headers={"Accept-Encoding":"identity","Cache-Control":"no-cache","User-Agent":"NEIS-Cache-Revalidation-Check/1.0"})
    with urlopen(req,timeout=20) as response:
        body=response.read()
        cache=response.headers.get("Cache-Control","")
        etag=response.headers.get("ETag","")
        if response.status!=200 or not body:raise RuntimeError("PUBLIC_ASSET_NOT_OK")
        if required_header and "no-cache" not in cache.lower():raise RuntimeError("PUBLIC_CACHE_REVALIDATION_HEADER_MISSING")
        if required_header and not etag:raise RuntimeError("PUBLIC_ETAG_MISSING")
        return response.status,cache,bool(etag),len(body)

def verify_etag_revalidation(url):
    first=Request(url,headers={"Accept-Encoding":"identity","Cache-Control":"no-cache","User-Agent":"NEIS-ETag-Probe/1.0"})
    with urlopen(first,timeout=20) as response:
        etag=response.headers.get("ETag")
        if response.status!=200 or not etag:
            raise RuntimeError("ETAG_FIRST_RESPONSE_INVALID")
    second=Request(url,headers={"Accept-Encoding":"identity","If-None-Match":etag,"User-Agent":"NEIS-ETag-Probe/1.0"})
    try:
        with urlopen(second,timeout=20) as response:
            status=response.status
    except HTTPError as error:
        status=error.code
    if status!=304:
        raise RuntimeError("ETAG_CONDITIONAL_REQUEST_NOT_304")
    return status

def rollback():
    global caddy_changed,worker_changed
    issues=[]
    try:
        if caddy_changed and caddy_path and caddy_before is not None:
            atomic_text(caddy_path,caddy_before,0o600 if caddy_path.stat().st_mode&0o077==0 else (caddy_path.stat().st_mode&0o777))
            caddy_changed=False
        if worker_changed and worker_path and worker_before is not None:
            atomic_text(worker_path,worker_before,worker_path.stat().st_mode&0o777)
            worker_changed=False
        if caddy_path:
            restore=run(DOCKER+["exec","supabase-caddy","caddy","reload","--config","/etc/caddy/Caddyfile","--adapter","caddyfile"],timeout=40,check=False)
            if restore.returncode:issues.append("reload_failed")
    except Exception:
        issues.append("restore_exception")
    print("CACHE_EFFICIENCY_ROLLBACK="+("FAILED" if issues else "SUCCESS"))
    if issues:print("CACHE_EFFICIENCY_ROLLBACK_HINT="+",".join(issues))

def main():
    global phase,caddy_path,worker_path,caddy_before,worker_before,caddy_changed,worker_changed,container_id,restart_count
    if not re.fullmatch(r"[0-9]+-[0-9]+",RUN_ID):raise RuntimeError("INVALID_RUN_ID")
    if not (BACKUPS.is_dir() and ROOT.is_dir() and STAGE.is_dir()):raise RuntimeError("OVH_STAGE_OR_ROOT_MISSING")
    staged=STAGE/SW_NAME
    if not staged.is_file() or staged.is_symlink() or staged.stat().st_size<1000:raise RuntimeError("STAGED_SERVICE_WORKER_MISSING")
    new_worker=staged.read_text()
    info,caddy_path,worker_path=get_release_and_caddy()
    container_id=info.get("Id")
    restart_count=info.get("RestartCount",0)
    old_worker=worker_path.read_text()
    validate_worker(new_worker,old_worker)
    caddy_before=caddy_path.read_text()
    caddy_after=build_caddy_text(caddy_before)

    phase="backup"
    BACKUP.mkdir(mode=0o700)
    os.chmod(BACKUP,0o700)
    shutil.copy2(caddy_path,BACKUP/"Caddyfile.before")
    shutil.copy2(worker_path,BACKUP/"neis-pwa-sw.js.before")
    os.chmod(BACKUP/"Caddyfile.before",0o600)
    os.chmod(BACKUP/"neis-pwa-sw.js.before",0o600)
    if not (BACKUP/"Caddyfile.before").stat().st_size or not (BACKUP/"neis-pwa-sw.js.before").stat().st_size:
        raise RuntimeError("ROLLBACK_BACKUP_FAILED")
    print("CADDYFILE_BACKUP=VERIFIED")
    print("SERVICE_WORKER_BACKUP=VERIFIED")
    print("CACHE_EFFICIENCY_BACKUPS=VERIFIED")

    if caddy_after!=caddy_before:
        phase="write_caddy_config"
        mode=caddy_path.stat().st_mode&0o777
        atomic_text(caddy_path,caddy_after,mode)
        caddy_changed=True

    phase="validate_caddy"
    valid=run(DOCKER+["exec","supabase-caddy","caddy","validate","--config","/etc/caddy/Caddyfile","--adapter","caddyfile"],timeout=40,check=False)
    if valid.returncode:
        raise RuntimeError("CADDY_CONFIG_VALIDATION_FAILED")

    phase="write_service_worker"
    mode=worker_path.stat().st_mode&0o777
    atomic_text(worker_path,new_worker,mode)
    worker_changed=True
    if worker_path.read_text()!=new_worker:raise RuntimeError("SERVICE_WORKER_WRITE_VERIFY_FAILED")

    phase="reload_caddy"
    reloaded=run(DOCKER+["exec","supabase-caddy","caddy","reload","--config","/etc/caddy/Caddyfile","--adapter","caddyfile"],timeout=45,check=False)
    if reloaded.returncode:raise RuntimeError("CADDY_GRACEFUL_RELOAD_FAILED")

    phase="verify_runtime"
    after=json.loads(output(DOCKER+["inspect","supabase-caddy"],timeout=15))[0]
    if after.get("Id")!=container_id or after.get("RestartCount",0)!=restart_count:
        raise RuntimeError("CADDY_CONTAINER_RESTART_DETECTED")
    adapted=run(DOCKER+["exec","supabase-caddy","caddy","adapt","--config","/etc/caddy/Caddyfile","--adapter","caddyfile"],timeout=25,check=False)
    if adapted.returncode or "Cache-Control" not in adapted.stdout or "no-cache" not in adapted.stdout:
        raise RuntimeError("CADDY_CACHE_HANDLER_NOT_ACTIVE")

    phase="verify_public_headers"
    release_html=(worker_path.parent/"index.html").read_text(errors="replace")
    checks=[]
    for asset in ("scripts/05-social.js","styles/app.css",SW_NAME):
        url=("https://neiscircle.site/"+SW_NAME) if asset==SW_NAME else public_asset_url(release_html,asset)
        status,cache,etag,size=public_check(url)
        checks.append((asset,status,cache,etag,size))
    for asset,status,cache,etag,size in checks:
        print("PUBLIC_REVALIDATION="+asset+";STATUS="+str(status)+";CACHE="+cache+";ETAG="+str(etag)+";BYTES="+str(size))
    if "no-cache" not in checks[0][2].lower() or "no-cache" not in checks[1][2].lower():
        raise RuntimeError("PUBLIC_JS_CSS_CACHE_HEADERS_NOT_ACTIVE")
    if "no-cache" not in checks[2][2].lower():
        raise RuntimeError("PUBLIC_SERVICE_WORKER_CACHE_HEADER_NOT_ACTIVE")
    for asset in ("scripts/05-social.js","styles/app.css"):
        url=public_asset_url(release_html,asset)
        status=verify_etag_revalidation(url)
        print("ETAG_REVALIDATION="+asset+";STATUS="+str(status))
        if status!=304:raise RuntimeError("ETAG_CONDITIONAL_REVALIDATION_FAILED")
    worker_public_url="https://neiscircle.site/"+SW_NAME
    with urlopen(Request(worker_public_url,headers={"Cache-Control":"no-cache"}),timeout=20) as response:
        public_worker=response.read().decode("utf-8","replace")
    if 'fetch(request, { cache: "no-cache" })' not in public_worker:
        raise RuntimeError("PUBLIC_SERVICE_WORKER_VERSION_NOT_ACTIVE")

    caddy_changed=False
    worker_changed=False
    print("STATIC_CODE_HTTP_REVALIDATION=ACTIVE")
    print("SERVICE_WORKER_BROWSER_CACHE=REVALIDATE_WITH_ETAG")
    print("CADDY_GRACEFUL_RELOAD=SUCCESS")
    print("CADDY_CONTAINER_RESTARTED=NO")
    print("DATABASE_AUTH_STORAGE=UNCHANGED")
    print("CACHE_EFFICIENCY_DEPLOY=SUCCESS")

if __name__=="__main__":
    try:
        main()
    except Exception as error:
        print("CACHE_EFFICIENCY_DEPLOY=BLOCKED_"+phase.upper(),file=sys.stderr)
        print("CACHE_EFFICIENCY_ERROR="+type(error).__name__,file=sys.stderr)
        print("CACHE_EFFICIENCY_DETAIL="+str(error)[:180],file=sys.stderr)
        if caddy_changed or worker_changed:rollback()
        raise SystemExit(1)
