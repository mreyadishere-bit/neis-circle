#!/usr/bin/env python3
"""Atomic OVH deploy for AI UI localization plus natural social-image proportions."""
from pathlib import Path
import copy,fcntl,json,os,re,shutil,subprocess,sys,time,urllib.error,urllib.request

ROOT=Path('/home/ubuntu/neis-supabase')
RUN=re.sub(r'[^0-9A-Za-z_-]','',os.environ.get('GITHUB_RUN_ID','manual'))
ATTEMPT=re.sub(r'[^0-9A-Za-z_-]','',os.environ.get('GITHUB_RUN_ATTEMPT','1'))
STAGE=Path('/home/ubuntu/neis-backups')/f'ui-translation-{RUN}-{ATTEMPT}'
EDGE_DEST=Path('/home/ubuntu/neis-backups')/f'edge-runtime-ui-translation-{RUN}-{ATTEMPT}'/'functions'
FRONT_DEST=Path('/home/ubuntu/neis-frontend/releases')/f'ui-translation-{RUN}-{ATTEMPT}'
EDGE_OVERLAY=ROOT/'docker-compose.timetable-ai-cloudflare.yml'
FRONT_OVERLAY=ROOT/'docker-compose.frontend-public.yml'
LOCK=Path('/home/ubuntu/neis-backups/locks/frontend-release.lock')
DOCKER=['sudo','-n','/usr/bin/docker']
BASE=['docker-compose.yml','docker-compose.security.yml','docker-compose.caddy.yml',
      'docker-compose.frontend-public.yml','docker-compose.auth-public-direct.yml']
phase='preflight'

def require(ok,code):
    if not ok:raise RuntimeError(code)
def run(args,timeout=100,check=True):
    result=subprocess.run(args,cwd=ROOT,text=True,capture_output=True,timeout=timeout)
    if check and result.returncode:raise RuntimeError('COMMAND_FAILED')
    return result.stdout
def compose_args(edge=True):
    files=list(BASE)
    if edge:
        for name in ('docker-compose.edge-integrations.yml','docker-compose.timetable-ai.yml',
                     'docker-compose.timetable-ai-gemini.yml'):
            if (ROOT/name).is_file():files.append(name)
        if EDGE_OVERLAY.is_file():files.append(EDGE_OVERLAY.name)
    return DOCKER+['compose']+[v for f in files for v in ('-f',f)]
def mounts(container,destination):
    data=json.loads(run(DOCKER+['inspect',container],timeout=25))[0]
    return [Path(m['Source']) for m in data.get('Mounts',[])
            if m.get('Type')=='bind' and m.get('Destination')==destination]
def config():
    return json.loads(run(compose_args()+['config','--format','json'],timeout=60))
def edge_mount(c):
    found=[v for v in c['services']['functions'].get('volumes',[])
           if v.get('target')=='/home/deno/functions']
    require(len(found)==1,'EDGE_FUNCTIONS_MOUNT_AMBIGUOUS')
    return found[0]
def verify_edge_config(before,after,old,new):
    a=copy.deepcopy(before['services']);b=copy.deepcopy(after['services'])
    require(a.keys()==b.keys(),'DOCKER_SERVICE_SET_CHANGED')
    for key in a:
        if key!='functions':require(a[key]==b[key],'UNRELATED_SERVICE_CHANGED')
    left=a['functions'];right=b['functions']
    require((left.pop('environment',{}) or {})==(right.pop('environment',{}) or {}),'EDGE_ENV_CHANGED')
    lv=left.pop('volumes',[]) or [];rv=right.pop('volumes',[]) or []
    require(len(lv)==len(rv),'EDGE_VOLUME_COUNT_CHANGED')
    switched=False
    for x,y in zip(lv,rv):
        if x.get('target')=='/home/deno/functions':
            old_source=Path(str(x.get('source') or ''))
            new_source=Path(str(y.get('source') or ''))
            if not old_source.is_absolute():old_source=ROOT/old_source
            if not new_source.is_absolute():new_source=ROOT/new_source
            require(old_source.resolve()==Path(old).resolve() and
                    new_source.resolve()==Path(new).resolve() and
                    x.get('target')==y.get('target') and x.get('read_only') is True and
                    {k:v for k,v in x.items() if k!='source'}=={k:v for k,v in y.items() if k!='source'},
                    'EDGE_FUNCTIONS_MOUNT_CHANGED')
            switched=True
        else:require(x==y,'UNRELATED_EDGE_VOLUME_CHANGED')
    require(switched,'EDGE_FUNCTIONS_MOUNT_MISSING')
    left.pop('env_file',None);right.pop('env_file',None)
    require(left==right,'EDGE_SERVICE_CONFIG_CHANGED')
def read_anon_key():
    # The anon key is intentionally public and already shipped in the active
    # frontend bundle. Read it from the live app first; never relax .env perms.
    live=mounts('supabase-caddy','/srv/neis-circle')
    if len(live)==1:
        core=live[0]/'scripts'/'01-core.js'
        if core.is_file():
            code=core.read_text()
            match=re.search(r'supabaseAnonKey\s*:\s*"([^"]+)"',code)
            if match and len(match.group(1))>40:
                return match.group(1)
    # Backward-compatible private fallback for deployments without the public
    # frontend key, but do not change file permissions or expose its contents.
    path=ROOT/'.env'
    require(path.is_file(),'OVH_ENV_MISSING')
    try:
        lines=path.read_text().splitlines()
    except PermissionError:
        raise RuntimeError('PUBLIC_ANON_KEY_NOT_FOUND')
    for line in lines:
        if line.startswith('ANON_KEY='):
            key=line.partition('=')[2].strip().strip('"').strip("'")
            if len(key)>40:return key
    raise RuntimeError('PUBLIC_ANON_KEY_NOT_FOUND')

def probe_edge(key):
    status=None
    for attempt in range(18):
        request=urllib.request.Request(
            'https://supabase.neiscircle.site/functions/v1/ui-translation',
            data=b'{"target":"ar","items":[]}',
            headers={'Content-Type':'application/json','apikey':key},method='POST')
        try:
            with urllib.request.urlopen(request,timeout=12) as response:status=response.status
        except urllib.error.HTTPError as error:status=error.code
        except (urllib.error.URLError,TimeoutError,OSError,ConnectionError):status=503
        if status==401:
            print('UI_TRANSLATION_EDGE_AUTH=PASS')
            return
        if status not in (502,503,504):break
        time.sleep(3)
    raise RuntimeError('EDGE_AUTH_PROBE_FAILED')
def digest(path):
    import hashlib
    return hashlib.sha256(path.read_bytes()).hexdigest()

def deploy_edge():
    global phase
    phase='edge_preflight'
    before=config()
    env=before['services']['functions'].get('environment',{}) or {}
    require(bool(env.get('CLOUDFLARE_API_TOKEN')) and bool(env.get('CLOUDFLARE_ACCOUNT_ID')),
            'CLOUDFLARE_ENV_NOT_ACTIVE')
    require(EDGE_OVERLAY.is_file() and (EDGE_OVERLAY.stat().st_mode&0o777)==0o600,
            'CLOUDFLARE_OVERLAY_NOT_PRIVATE')
    live=mounts('supabase-edge-functions','/home/deno/functions')
    require(len(live)==1 and live[0].is_dir(),'EDGE_LIVE_MOUNT_INVALID')
    old=live[0]
    require((old/'main'/'index.ts').is_file(),'EDGE_MAIN_MISSING')
    active_mount=edge_mount(before)
    configured_source=str(active_mount.get('source') or '')
    require(bool(configured_source),'EDGE_COMPOSE_MOUNT_SOURCE_MISSING')
    configured_path=Path(configured_source)
    if not configured_path.is_absolute():
        configured_path=ROOT/configured_path
    live_resolved=old.resolve()
    configured_resolved=configured_path.resolve()
    require(configured_resolved.is_dir() and
            (configured_resolved/'main'/'index.ts').is_file(),
            'EDGE_COMPOSE_MOUNT_SOURCE_INVALID')
    print('EDGE_MOUNT_LIVE='+str(old))
    print('EDGE_MOUNT_COMPOSE='+configured_source)
    print('EDGE_MOUNT_BASE=LIVE_RUNTIME_SOURCE')
    print('EDGE_MOUNT_OVERRIDE_WILL_BE_REALIGNED=YES')
    source=STAGE/'index.ts'
    require(source.is_file() and 'Deno.serve' in source.read_text(),'EDGE_SOURCE_NOT_STAGED')
    require(not EDGE_DEST.exists(),'EDGE_RELEASE_COLLISION')
    overlay_before=EDGE_OVERLAY.read_bytes()
    text=overlay_before.decode('utf-8')
    require(text.count(configured_source)==1,'EDGE_OVERLAY_SOURCE_NOT_UNIQUE')
    backup=STAGE/'edge-overlay.before'
    backup.write_bytes(overlay_before);backup.chmod(0o600)
    phase='edge_build'
    EDGE_DEST.parent.mkdir(parents=True,exist_ok=True)
    shutil.copytree(old,EDGE_DEST)
    (EDGE_DEST/'ui-translation').mkdir(parents=True,exist_ok=True)
    shutil.copy2(source,EDGE_DEST/'ui-translation'/'index.ts')
    updated=text.replace(configured_source,str(EDGE_DEST),1)
    temp=Path(str(EDGE_OVERLAY)+'.tmp-'+RUN+'-'+ATTEMPT)
    fd=os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w',encoding='utf-8') as stream:stream.write(updated)
    os.replace(temp,EDGE_OVERLAY)
    try:
        verify_edge_config(before,config(),configured_path,EDGE_DEST)
        run(compose_args()+['config','--quiet'],timeout=55)
        phase='edge_activate'
        run(compose_args()+['up','-d','--no-deps','--force-recreate','functions'],timeout=150)
        probe_edge(read_anon_key())
    except Exception as original:
        print('UI_TRANSLATION_EDGE_ACTIVATION_ERROR_TYPE='+type(original).__name__)
        EDGE_OVERLAY.write_bytes(overlay_before)
        try:
            run(compose_args()+['up','-d','--no-deps','--force-recreate','functions'],timeout=120,check=False)
            print('UI_TRANSLATION_EDGE=ROLLED_BACK')
        except Exception as rollback_error:
            print('UI_TRANSLATION_EDGE_ROLLBACK_ERROR_TYPE='+type(rollback_error).__name__)
        raise original

def deploy_frontend():
    global phase
    phase='frontend_preflight'
    live=mounts('supabase-caddy','/srv/neis-circle')
    require(len(live)==1,'FRONTEND_LIVE_MOUNT_INVALID')
    source=live[0]
    require(source.is_dir() and source.parent==Path('/home/ubuntu/neis-frontend/releases'),
            'FRONTEND_NOT_IMMUTABLE_RELEASE')
    require(FRONT_OVERLAY.is_file(),'FRONTEND_OVERLAY_MISSING')
    overlay=FRONT_OVERLAY.read_text()
    require(overlay.count(str(source))==1,'FRONTEND_OVERLAY_BIND_MISMATCH')
    html=(source/'index.html').read_text()
    script_pattern=r'scripts/language-quality-v1\.js\?v=(?:20261203-quality-v1|ai-contextual-[A-Za-z0-9_-]+)'
    script_matches=re.findall(script_pattern,html)
    share_image_present=any(marker in html for marker in (
        'assets/share/home-main.webp',
        'assets/share/home-main-natural.webp',
        'home-main-natural.webp?v=20261203-natural-ratio'
    ))
    print('ACTIVE_FRONTEND_AI_SCRIPT_MATCHES='+str(len(script_matches)))
    print('ACTIVE_FRONTEND_SHARE_IMAGE_PRESENT='+str(share_image_present))
    require(len(script_matches)==1 and share_image_present,'ACTIVE_FRONTEND_UNEXPECTED')
    js=STAGE/'language-quality-v1.js';image=STAGE/'home-main-natural.webp'
    require(js.is_file() and image.is_file(),'FRONTEND_FILES_MISSING')
    require(image.read_bytes()[:4]==b'RIFF' and image.read_bytes()[8:12]==b'WEBP','NATURAL_SOCIAL_IMAGE_INVALID')
    require(not FRONT_DEST.exists(),'FRONTEND_RELEASE_COLLISION')
    phase='frontend_build'
    temp=Path(str(FRONT_DEST)+'.building')
    shutil.copytree(source,temp)
    shutil.copy2(js,temp/'scripts/language-quality-v1.js')
    shutil.copy2(image,temp/'assets/share/home-main-natural.webp')
    updated,count=re.subn(script_pattern,'scripts/language-quality-v1.js?v=ai-contextual-'+RUN,html,count=1)
    require(count==1,'LANGUAGE_SCRIPT_REFERENCE_MISMATCH')
    image_url='https://neiscircle.site/assets/share/home-main-natural.webp?v=20261203-natural-ratio'
    for name in ('og:image','og:image:secure_url','twitter:image'):
        pattern=r'(<meta\s+(?:property|name)="'+re.escape(name)+r'"\s+content=")[^"]*(")'
        updated,count=re.subn(pattern,lambda m:m.group(1)+image_url+m.group(2),updated,count=1)
        require(count==1,'SOCIAL_META_MISSING_'+name)
    (temp/'index.html').write_text(updated)
    require('ai-contextual-'+RUN in updated and image_url in updated,'FRONTEND_INDEX_NOT_PATCHED')
    temp.rename(FRONT_DEST)
    phase='frontend_activate';changed=False
    try:
        FRONT_OVERLAY.write_text(overlay.replace(str(source),str(FRONT_DEST),1));changed=True
        run(compose_args(edge=False)+['config','--quiet'],timeout=55)
        run(compose_args(edge=False)+['up','-d','--no-deps','caddy'],timeout=150)
        cid=run(compose_args(edge=False)+['ps','-q','caddy'],timeout=25).strip()
        require(bool(cid),'CADDY_NOT_RUNNING')
        active=run(DOCKER+['exec',cid,'cat','/srv/neis-circle/index.html'],timeout=25)
        require('ai-contextual-'+RUN in active and image_url in active,'LIVE_FRONTEND_INDEX_FAILED')
        require(run(DOCKER+['exec',cid,'sha256sum','/srv/neis-circle/scripts/language-quality-v1.js'],timeout=25).split()[0]==digest(js),
                'LIVE_LANGUAGE_JS_HASH_FAILED')
        require(run(DOCKER+['exec',cid,'sha256sum','/srv/neis-circle/assets/share/home-main-natural.webp'],timeout=25).split()[0]==digest(image),
                'LIVE_SOCIAL_IMAGE_HASH_FAILED')
    except Exception:
        if changed:
            FRONT_OVERLAY.write_text(overlay)
            run(compose_args(edge=False)+['up','-d','--no-deps','caddy'],timeout=120,check=False)
            print('UI_TRANSLATION_FRONTEND=ROLLED_BACK')
        raise

def main():
    LOCK.parent.mkdir(parents=True,exist_ok=True)
    with LOCK.open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        deploy_edge()
        deploy_frontend()
    print('AI_UI_LOCALIZATION=DEPLOYED')
    print('CONTEXTUAL_AR_EN_TRANSLATION=ENABLED')
    print('USER_CONTENT_AND_NAMES=NEVER_SENT_TO_AI')
    print('AI_TRANSLATION_CACHE=CLIENT_LOCAL')
    print('SOCIAL_IMAGE=1200x630_NATURAL_RATIO')
    print('DATABASE_SCHEMA=UNCHANGED')
    print('NON_FRONTEND_SERVICES=UNCHANGED')

if __name__=='__main__':
    try:main()
    except Exception as error:
        safe={'OVH_ENV_MISSING','OVH_ANON_KEY_MISSING','CLOUDFLARE_ENV_NOT_ACTIVE',
         'CLOUDFLARE_OVERLAY_NOT_PRIVATE','EDGE_LIVE_MOUNT_INVALID','EDGE_MAIN_MISSING',
         'EDGE_COMPOSE_MOUNT_MISMATCH','EDGE_SOURCE_NOT_STAGED','EDGE_RELEASE_COLLISION',
         'EDGE_OVERLAY_SOURCE_NOT_UNIQUE','EDGE_FUNCTIONS_MOUNT_AMBIGUOUS','DOCKER_SERVICE_SET_CHANGED',
         'UNRELATED_SERVICE_CHANGED','EDGE_ENV_CHANGED','EDGE_VOLUME_COUNT_CHANGED',
         'EDGE_FUNCTIONS_MOUNT_CHANGED','UNRELATED_EDGE_VOLUME_CHANGED','EDGE_FUNCTIONS_MOUNT_MISSING',
         'EDGE_SERVICE_CONFIG_CHANGED','EDGE_AUTH_PROBE_FAILED','FRONTEND_LIVE_MOUNT_INVALID',
         'FRONTEND_NOT_IMMUTABLE_RELEASE','FRONTEND_OVERLAY_MISSING','FRONTEND_OVERLAY_BIND_MISMATCH',
         'ACTIVE_FRONTEND_UNEXPECTED','FRONTEND_FILES_MISSING','NATURAL_SOCIAL_IMAGE_INVALID',
         'FRONTEND_RELEASE_COLLISION','SOCIAL_META_MISSING_og:image','SOCIAL_META_MISSING_og:image:secure_url',
         'SOCIAL_META_MISSING_twitter:image','FRONTEND_INDEX_NOT_PATCHED','CADDY_NOT_RUNNING',
         'LIVE_FRONTEND_INDEX_FAILED','LIVE_LANGUAGE_JS_HASH_FAILED','LIVE_SOCIAL_IMAGE_HASH_FAILED',
         'COMMAND_FAILED'}
        reason=str(error) if str(error) in safe else 'UNEXPECTED_'+type(error).__name__
        print('UI_TRANSLATION_DEPLOY=FAILED_'+phase.upper()+'_'+reason,file=sys.stderr)
        raise SystemExit(1)
