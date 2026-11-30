#!/usr/bin/env python3
"""Deploy only the bounded Auth session-startup fix to the OVH frontend."""
import hashlib, json, os, pathlib, re, shutil, subprocess, sys

ROOT = pathlib.Path('/home/ubuntu/neis-supabase')
STAGE = pathlib.Path('/home/ubuntu/neis-backups/auth-session-startup-20261130')
RELEASES = pathlib.Path('/home/ubuntu/neis-frontend/releases')
OVERLAY = ROOT / 'docker-compose.frontend-public.yml'
DOCKER = ['sudo', '-n', '/usr/bin/docker']
COMPOSE = DOCKER + ['compose'] + [x for f in (
    'docker-compose.yml', 'docker-compose.security.yml', 'docker-compose.caddy.yml',
    'docker-compose.frontend-public.yml', 'docker-compose.auth-public-direct.yml'
) for x in ('-f', f)]
MARKER_BASE = '20261130-auth-init-session-timeout'
ASSETS = ('scripts/01-core.js', 'scripts/03-auth-i18n.js', 'scripts/multi-school-v1.js', 'scripts/pwa-install-v117.js')
def require(condition, message):
    if not condition: raise RuntimeError(message)
def run(cmd, timeout=90, check=True):
    p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
    if check and p.returncode: raise RuntimeError('COMMAND_FAILED')
    return p.stdout
def digest(value): return hashlib.sha256(value.encode()).hexdigest()
def main():
    require(STAGE.is_dir() and OVERLAY.is_file() and RELEASES.is_dir(), 'STAGE_MISSING')
    incoming = {asset: STAGE / pathlib.Path(asset).name for asset in ASSETS}
    require(all(path.is_file() for path in incoming.values()), 'STAGE_MISSING')
    sources = {asset: path.read_text() for asset, path in incoming.items()}
    core = sources['scripts/01-core.js']
    auth = sources['scripts/03-auth-i18n.js']
    multi = sources['scripts/multi-school-v1.js']
    pwa = sources['scripts/pwa-install-v117.js']
    require(all(v in core for v in (
        "function neisInitialSessionWithTimeout(client,ms=7000){",
        "const initial=await neisInitialSessionWithTimeout(sb,7000);",
        "window.__NEISInitialSessionRestoreCompleted=true;",
        "window.__NEISInitialSessionRestoreTimedOut=true;",
        "lateInitialSession",
        "shouldResumeAuthBootstrap",
        "window.__NEISResumeAuthBootstrap"
    )), 'INITIAL_AUTH_SESSION_SOURCE_MISSING')
    require(all(v in auth for v in (
        "const name=state.profile?.name||'';",
        "state.profile={name:'',username:'',grade:'',branch:'',campus:'',school_name:'NEIS',bio:'',interests:'',role:'student'};",
        "name:p.full_name||'',",
        "if(profileCheckFinished && state.onboardingComplete!==true && profileLooksComplete())",
        "function authSessionWithTimeout(operation,ms,code){",
        "if(authUser?.id)return {data:{session:{user:authUser}},error:null};",
        "authSessionWithTimeout(()=>sb.auth.getSession(),7000,'auth_session_timeout')",
        "authSessionWithTimeout(()=>sb.auth.getSession(),7000,'auth_session_retry_timeout')",
        "window.__NEISInitialSessionRestoreCompleted===true",
        "let neisV4InitInFlight=null;",
        "window.__NEISResumeAuthBootstrap=async function()",
        "authUser=data.session?.user||authUser||null;",
        "state.onboardingComplete=false;",
        "get saveOnboarding(){return saveOnboarding}"
    )), 'AUTH_ONBOARDING_SOURCE_MISSING')
    require(all(v in multi for v in (
        "let onboardingSaveInFlight=false;",
        ".upsert(",
        "{onConflict:'id'}",
        "profile_save_unconfirmed",
        "identity_verification_status",
        "state.onboardingComplete=true;"
    )), 'ONBOARDING_SAVE_SOURCE_MISSING')
    require(all(v in pwa for v in (
        "const registrationInProgress=!!document.querySelector('#onboardForm, #phoneGateForm');",
        "const accountBootstrapPending=typeof state!=='undefined'&&state.onboardingComplete!==true;",
        "const phoneVerificationPending=typeof state==='undefined'||",
        "state.identityVerification?.__loaded!==true||",
        "!(state.identityVerification.phone_validated||state.identityVerification.phone_verified);",
        "const appNotReady=!document.body.classList.contains('app-ready');",
        "scheduleNotificationOnboarding(2500);"
    )), 'ONBOARDING_NOTIFICATION_GUARD_MISSING')
    for asset in ASSETS:
        run(['node', '--check', str(incoming[asset])], timeout=20)
    run(COMPOSE + ['config', '--quiet'], timeout=50)
    inspection = json.loads(run(DOCKER+['inspect','supabase-caddy'],timeout=30))[0]
    mounts = [m['Source'] for m in inspection.get('Mounts',[]) if
              m.get('Type')=='bind' and m.get('Destination')=='/srv/neis-circle']
    require(len(mounts)==1,'BIND_MISSING')
    old=pathlib.Path(mounts[0])
    require(old.is_dir() and old.parent==RELEASES,'UNEXPECTED_RELEASE')
    original=OVERLAY.read_text()
    require(original.count(str(old))==1,'OVERLAY_CHANGED')
    html=(old/'index.html').read_text()
    require(all(html.count(asset)==1 for asset in ASSETS) and
            html.count('</body>')==1 and html.count('</head>')==1,'UNEXPECTED_INDEX')
    require(all((old/asset).is_file() for asset in ASSETS), 'MISSING_OLD_AUTH_ASSET')
    count=sum(x.is_file() for x in old.rglob('*'))
    require(count>100,'INCOMPLETE_RELEASE')
    revision=os.environ.get('GITHUB_SHA','')[:12]
    require(bool(re.fullmatch('[a-f0-9]{12}',revision)),'INVALID_REVISION')
    # Every immutable release gets a fresh asset URL so browsers cannot reuse
    # the previous Auth script from cache after the Caddy release switch.
    version_marker=MARKER_BASE+'-'+revision
    target=RELEASES / ('auth-session-startup-'+revision)
    temp=pathlib.Path(str(target)+'.building')
    require(not target.exists() and not temp.exists(),'RELEASE_ALREADY_EXISTS')
    # Preserve the full live frontend; replace only the two auth startup scripts.
    shutil.copytree(old,temp)
    for asset in ASSETS:
        shutil.copy2(incoming[asset],temp/asset)
    updated=html
    for asset in ASSETS:
        pattern='('+re.escape(asset)+r')(?:\?[^"\s]*)?'
        updated,n=re.subn(pattern,lambda m:m.group(1)+'?v='+version_marker,updated,count=1)
        require(n==1,'INDEX_PATCH_FAILED_'+pathlib.Path(asset).name)
    (temp/'index.html').write_text(updated)
    require(sum(x.is_file() for x in temp.rglob('*'))==count,'COPY_INVALID')
    for asset in ASSETS:
        require(digest((temp/asset).read_text())==digest(sources[asset]),'COPY_INVALID_'+pathlib.Path(asset).name)
    temp.rename(target)
    changed=False
    try:
        OVERLAY.write_text(original.replace(str(old),str(target),1));changed=True
        run(COMPOSE+['config','--quiet'],timeout=50)
        run(COMPOSE+['up','-d','--no-deps','caddy'],timeout=150)
        cid=run(COMPOSE+['ps','-q','caddy'],timeout=30).strip()
        require(bool(cid),'CADDY_DOWN')
        live_index=run(DOCKER+['exec',cid,'cat','/srv/neis-circle/index.html'],timeout=30)
        live_codes={asset:run(DOCKER+['exec',cid,'cat','/srv/neis-circle/'+asset],timeout=30) for asset in ASSETS}
        require(all(asset+'?v='+version_marker in live_index for asset in ASSETS),'LIVE_INDEX_ASSET_MISMATCH')
        require(all(digest(live_codes[asset])==digest(sources[asset]) for asset in ASSETS),'LIVE_ASSET_HASH_MISMATCH')
        conf=run(DOCKER+['exec',cid,'cat','/etc/caddy/Caddyfile'],timeout=30)
        require(all(x in conf for x in ('reverse_proxy rest:3000','reverse_proxy auth:9999','basic_auth')),
                'AUTH_PROXY_CHANGED')
        require(all(v in live_codes['scripts/01-core.js'] for v in (
            "function neisInitialSessionWithTimeout(client,ms=7000){",
            "const initial=await neisInitialSessionWithTimeout(sb,7000);",
            "window.__NEISInitialSessionRestoreCompleted=true;",
            "window.__NEISInitialSessionRestoreTimedOut=true;",
            "shouldResumeAuthBootstrap",
            "window.__NEISResumeAuthBootstrap"
        )), 'LIVE_INITIAL_AUTH_SESSION_FIX_FAILED')
        require(all(v in live_codes['scripts/03-auth-i18n.js'] for v in (
            "const name=state.profile?.name||'';",
            "auth_session_retry_timeout",
            "window.__NEISInitialSessionRestoreCompleted===true",
            "let neisV4InitInFlight=null;",
            "window.__NEISResumeAuthBootstrap=async function()",
            "authUser=data.session?.user||authUser||null;",
            "state.onboardingComplete=false;",
            "get saveOnboarding(){return saveOnboarding}"
        )), 'LIVE_AUTH_SESSION_STARTUP_FIX_FAILED')
        require(all(v in live_codes['scripts/multi-school-v1.js'] for v in (
            "let onboardingSaveInFlight=false;",
            ".upsert(",
            "{onConflict:'id'}",
            "profile_save_unconfirmed",
            "identity_verification_status",
            "state.onboardingComplete=true;"
        )), 'LIVE_ONBOARDING_SAVE_FIX_FAILED')
        require(all(v in live_codes['scripts/pwa-install-v117.js'] for v in (
            "const registrationInProgress=!!document.querySelector('#onboardForm, #phoneGateForm');",
            "const accountBootstrapPending=typeof state!=='undefined'&&state.onboardingComplete!==true;",
            "const phoneVerificationPending=typeof state==='undefined'||",
            "state.identityVerification?.__loaded!==true||",
            "!(state.identityVerification.phone_validated||state.identityVerification.phone_verified);",
            "const appNotReady=!document.body.classList.contains('app-ready');",
            "scheduleNotificationOnboarding(2500);"
        )), 'LIVE_ONBOARDING_NOTIFICATION_GUARD_FAILED')
    except Exception:
        if changed:
            OVERLAY.write_text(original)
            run(COMPOSE+['up','-d','--no-deps','caddy'],timeout=120,check=False)
            print('AUTH_SESSION_OVH=ROLLED_BACK')
        raise
    print('AUTH_SESSION_OVH=DEPLOYED_AND_VERIFIED')
    print('FRONTEND_REVISION='+revision)
    print('DATABASE_AND_OTHER_SERVICES=UNCHANGED')

if __name__=='__main__':
    try: main()
    except Exception as error:
        print('AUTH_SESSION_OVH=FAILED_'+str(error)[:75],file=sys.stderr)
        sys.exit(1)
