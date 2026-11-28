#!/usr/bin/env python3
"""Read-only production frontend and Caddy performance audit. Never changes services."""
import json, re, subprocess
from pathlib import Path
from urllib.request import Request, urlopen

DOCKER=["sudo","-n","/usr/bin/docker"]
BASE="https://neiscircle.site"

def run(cmd,timeout=25):
    return subprocess.run(cmd,text=True,capture_output=True,timeout=timeout)

def yes(value):
    return "YES" if value else "NO"

def main():
    inspected=run(DOCKER+["inspect","supabase-caddy"],timeout=15)
    if inspected.returncode:
        print("PERF_AUDIT=CADDY_INSPECT_FAILED");return 1
    info=json.loads(inspected.stdout)[0]
    mounts=info.get("Mounts",[])
    roots=[Path(m["Source"]) for m in mounts if m.get("Destination")=="/srv/neis-circle" and m.get("Type")=="bind"]
    configs=[Path(m["Source"]) for m in mounts if m.get("Destination")=="/etc/caddy" and m.get("Type")=="bind"]
    if len(roots)!=1 or not roots[0].is_dir():
        print("PERF_AUDIT=ACTIVE_FRONTEND_MOUNT_UNEXPECTED");return 1
    release=roots[0]
    html_path=release/"index.html"
    if not html_path.is_file():
        print("PERF_AUDIT=INDEX_MISSING");return 1
    html=html_path.read_text(errors="replace")
    worker=release/"neis-pwa-sw.js"
    worker_text=worker.read_text(errors="replace") if worker.is_file() else ""

    script_tags=list(re.finditer(r"<script\b[^>]*\bsrc=[\"'][^\"']+[\"'][^>]*>",html,re.I))
    script_paths=[]
    for match in script_tags:
        src=re.search(r"\bsrc=[\"']([^\"']+)",match.group(0),re.I)
        if not src:continue
        value=src.group(1)
        if value.startswith(("http://","https://","//")):continue
        path=value.split("?",1)[0].lstrip("/")
        if path not in script_paths:script_paths.append(path)

    style_tags=list(re.finditer(r"<link\b[^>]*\bhref=[\"'][^\"']+[\"'][^>]*>",html,re.I))
    styles=[]
    for match in style_tags:
        tag=match.group(0)
        href=re.search(r"\bhref=[\"']([^\"']+)",tag,re.I)
        if not href or not re.search(r"\.css(?:\?|[\"'])",tag,re.I):continue
        value=href.group(1)
        if not value.startswith("styles/"):continue
        path=value.split("?",1)[0]
        if path not in styles:styles.append(path)

    def file_bytes(paths):
        return sum((release/p).stat().st_size for p in paths if (release/p).is_file())
    scripts=[p for p in script_paths if (release/p).is_file()]
    css=[p for p in styles if (release/p).is_file()]
    print("ACTIVE_RELEASE="+release.name)
    print("SCRIPT_TAGS="+str(len(script_tags)))
    print("UNIQUE_LOCAL_SCRIPT_FILES="+str(len(scripts)))
    print("SCRIPT_TAGS_DEFER="+str(sum(bool(re.search(r"\bdefer\b",m.group(0),re.I)) for m in script_tags)))
    print("SCRIPT_TAGS_ASYNC="+str(sum(bool(re.search(r"\basync\b",m.group(0),re.I)) for m in script_tags)))
    print("UNIQUE_LOCAL_SCRIPT_RAW_KB="+str(round(file_bytes(scripts)/1024)))
    print("UNIQUE_LOCAL_STYLESHEETS="+str(len(css)))
    print("UNIQUE_LOCAL_CSS_RAW_KB="+str(round(file_bytes(css)/1024)))
    print("PWA_CODE_FETCH_USES_NO_STORE="+yes(bool(re.search(r"fetch\(request,\s*\{\s*cache:\s*[\"']no-store",worker_text))))
    print("PWA_HAS_CODE_CACHE_FALLBACK="+yes("if (isCode)" in worker_text and "const cached = await cache.match(request)" in worker_text))
    top_js=sorted(((p,(release/p).stat().st_size) for p in scripts),key=lambda item:item[1],reverse=True)[:10]
    top_css=sorted(((p,(release/p).stat().st_size) for p in css),key=lambda item:item[1],reverse=True)[:10]
    print("TOP_JS_FILES="+",".join(p+":"+str(round(n/1024))+"KB" for p,n in top_js))
    print("TOP_CSS_FILES="+",".join(p+":"+str(round(n/1024))+"KB" for p,n in top_css))

    caddy_text=""
    if len(configs)==1:
        caddyfile=configs[0]/"Caddyfile"
        if caddyfile.is_file():caddy_text=caddyfile.read_text(errors="replace")
    print("CADDY_HAS_ENCODE_DIRECTIVE="+yes(bool(re.search(r"(?m)^\s*encode\b",caddy_text))))
    print("CADDY_HAS_GZIP="+yes(bool(re.search(r"\bgzip\b",caddy_text))))
    print("CADDY_HAS_ZSTD="+yes(bool(re.search(r"\bzstd\b",caddy_text))))
    print("CADDY_HAS_CACHE_HEADER="+yes(bool(re.search(r"(?m)^\s*header\b[^\n]*Cache-Control",caddy_text))))

    candidates=["/"]
    for desired in ("styles/app.css","styles/mobile-v30.css","scripts/05-social.js","scripts/01-core.js"):
        if not (release/desired).is_file():continue
        match=re.search(r"""(?:src|href)=[\"']"""+re.escape(desired)+r"""([^\"']*)[\"']""",html,re.I)
        candidates.append("/"+desired+(match.group(1) if match else ""))
    for path in candidates:
        request=Request(BASE+path,headers={"Accept-Encoding":"gzip, br, zstd","User-Agent":"NEIS-ReadOnly-Performance-Audit/1.0"})
        try:
            with urlopen(request,timeout=20) as response:
                body=response.read()
                headers=response.headers
                print("HTTP_ASSET="+path.split("?",1)[0]+
                    ";STATUS="+str(response.status)+
                    ";BYTES="+str(len(body))+
                    ";ENCODING="+(headers.get("Content-Encoding") or "identity")+
                    ";CACHE="+(headers.get("Cache-Control") or "unset")+
                    ";ETAG="+yes(bool(headers.get("ETag"))))
        except Exception as error:
            print("HTTP_ASSET_ERROR="+path.split("?",1)[0]+";TYPE="+type(error).__name__)
    match=re.search(r'''const VERSION\s*=\s*["']([^"']+)''',worker_text)
    print("PWA_SW_VERSION="+(match.group(1) if match else "UNKNOWN"))
    print("PERF_AUDIT=READ_ONLY_COMPLETE")
    return 0

if __name__=="__main__":
    raise SystemExit(main())
