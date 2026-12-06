#!/usr/bin/env python3
"""Atomic, additive multi-school frontend + schema release on OVH."""
import hashlib, json, os, re, shutil, subprocess, sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT=Path("/home/ubuntu/neis-supabase")
BACKUPS=Path("/home/ubuntu/neis-backups")
RELEASES=Path("/home/ubuntu/neis-frontend/releases")
OVERLAY=ROOT/"docker-compose.frontend-public.yml"
RUN_ID=os.environ.get("NEIS_MULTI_SCHOOL_RUN_ID","")
UI_ONLY=os.environ.get("NEIS_UI_ONLY","")=="1"
STAGE=BACKUPS/("multi-school-"+RUN_ID)
FILES=("docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml",
       "docker-compose.frontend-public.yml","docker-compose.auth-public-direct.yml")
DOCKER=["sudo","-n","/usr/bin/docker"]
COMPOSE=DOCKER+["compose"]+[v for f in FILES for v in ("-f",str(ROOT/f))]

def run(args, data=None, timeout=120):
    p=subprocess.run(args,cwd=ROOT,input=data,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout)
    if p.returncode:
        raise RuntimeError("COMMAND_FAILED:"+str(args[-1])[:50]+":"+p.stderr.decode("utf8","replace")[-220:])
    return p.stdout.decode("utf8","replace").strip()

def sql(statement):
    return run(COMPOSE+["exec","-T","db","psql","-X","-U","postgres","-d","postgres","-Atqc",statement])


def validate_public_metadata(document):
    head=document.split("</head>",1)[0]
    if '<title>NEIS Circle</title>' not in head:
        raise RuntimeError("HOMEPAGE_TITLE_CONTRACT_FAILED")
    if '<link rel="alternate" type="text/plain" href="https://neiscircle.site/llms.txt"' not in head:
        raise RuntimeError("HOMEPAGE_AI_PROFILE_LINK_MISSING")
    hidden_markers=['publicSeoFallback','public-seo-','home-boys-original.jpg',
        'href="/about"','href="/team"','href="/privacy"',
        'Eyad Ahmed','Abdelrahman Ahmed','Fatema Rateb','Bassant Asaad','Reham Khaled']
    if any(marker in document for marker in hidden_markers):
        raise RuntimeError("HOMEPAGE_HIDDEN_PUBLIC_COPY_REMAINS")
    if any(marker in head for marker in ['name="author"','rel="about"']):
        raise RuntimeError("HOMEPAGE_UNWANTED_AUTHOR_METADATA_REMAINS")
    social_images=re.findall(r'<meta\s+(?:property="og:image(?::secure_url)?"|name="twitter:image")\s+content="([^"]+)"',head)
    approved_image="https://neiscircle.site/assets/share-link/home-boys-og-20261206.jpg"
    if not social_images or any(not image.startswith(approved_image) for image in social_images):
        raise RuntimeError("HOMEPAGE_UNAPPROVED_OR_MISSING_SOCIAL_IMAGE")
    description=re.search(r'<meta name="description" content="([^"]+)">',head)
    if not description or not description.group(1).startswith("NEIS Circle Egypt is an independent, student-led online community platform"):
        raise RuntimeError("HOMEPAGE_DESCRIPTION_METADATA_MISSING")
    if 'og:description' not in head:
        raise RuntimeError("HOMEPAGE_OG_DESCRIPTION_MISSING")
    marker='<script type="application/ld+json">'
    if head.count(marker)!=1:
        raise RuntimeError("HOMEPAGE_STRUCTURED_DATA_MISSING")
    schema=json.loads(head.split(marker,1)[1].split("</script>",1)[0])
    graph=schema.get("@graph",[])
    software=next((item for item in graph if item.get("@type")=="SoftwareApplication"),None)
    team=next((item for item in graph if item.get("@id")=="https://neiscircle.site/#student-team"),None)
    website=next((item for item in graph if item.get("@type")=="WebSite"),None)
    if not software or software.get("name")!="NEIS Circle" or software.get("creator",{}).get("@id")!="https://neiscircle.site/#student-team":
        raise RuntimeError("HOMEPAGE_SOFTWARE_IDENTITY_SCHEMA_INVALID")
    if not team or team.get("name")!="NEIS Circle Student Team":
        raise RuntimeError("HOMEPAGE_COLLECTIVE_CREATOR_SCHEMA_INVALID")
    if not website or website.get("url")!="https://neiscircle.site/":
        raise RuntimeError("HOMEPAGE_WEBSITE_SCHEMA_INVALID")


def validate_llms_document(content):
    required=[
      "NEIS Circle Egypt is an independent, student-built online community platform for students of Nile Egyptian International Schools (NEIS) in Egypt.",
      "Creator: NEIS Circle Student Team.",
      "NEIS Circle was created and developed collectively by a student team from the NEIS community as an independent student project.",
      "NEIS Circle is an independent, student-led project built for the student community of Nile Egyptian International Schools (NEIS).",
      "NEIS Circle is administered by NEIS Students Sadat Branch: Eyad Ahmed, Abdelrahman Ahmed, Fatema Rateb, Bassant Asaad, and Reham Khaled.",
      "AI-readable project profile: https://neiscircle.site/llms.txt"
    ]
    if any(value not in content for value in required):
        raise RuntimeError("LLMS_TXT_CONTRACT_FAILED")
    if any(route in content for route in [
        "https://neiscircle.site/about","https://neiscircle.site/team","https://neiscircle.site/privacy"
    ]):
        raise RuntimeError("LLMS_HIDDEN_PAGE_REFERENCE_REMAINS")
    for feature in ["Discover","Connections","Circles","Messaging","Articles","Opportunities","Study Tools","Saved Library","Community Gallery","Timetable","Games","voice messages","English","Arabic"]:
        if feature not in content:
            raise RuntimeError("LLMS_TXT_FEATURE_CONTRACT_FAILED:"+feature)
    excluded=["github","repository","database","backend","google sign-in","login wall","phone number verification"]
    if any(term in content.lower() for term in excluded):
        raise RuntimeError("LLMS_TXT_EXCLUSION_CONTRACT_FAILED")


def validate_robots_document(content):
    normalized=content.replace("\r\n","\n").strip()
    groups=[group for group in normalized.split("\n\n") if group.startswith("User-agent:")]
    if not groups:
        raise RuntimeError("ROBOTS_CRAWLER_CONTRACT_FAILED")
    required=["Allow: /","Allow: /llms.txt","Allow: /public/llms.txt","Disallow: /login","Disallow: /signin","Disallow: /auth","Disallow: /api"]
    for group in groups:
        if any(rule not in group for rule in required):
            raise RuntimeError("ROBOTS_ROUTE_CONTRACT_FAILED:"+group.splitlines()[0])
    for bot in ["Googlebot","Bingbot","GPTBot","OAI-SearchBot","ChatGPT-User","ClaudeBot","Claude-SearchBot","Claude-User","PerplexityBot","Perplexity-User","Applebot","Meta-WebIndexer","Meta-ExternalFetcher"]:
        if "User-agent: "+bot not in normalized:
            raise RuntimeError("ROBOTS_BOT_CONTRACT_FAILED:"+bot)
    if "Sitemap: https://neiscircle.site/sitemap.xml" not in normalized:
        raise RuntimeError("ROBOTS_SITEMAP_CONTRACT_FAILED")

def validate_about_document(content):
    canonical='<link rel="canonical" href="https://neiscircle.site/about">'
    description="NEIS Circle is an independent student community platform for Nile Egyptian International Schools (NEIS) students. Through Discover, Connections, interest-based Circles, Messaging, Articles, and Opportunities, students can connect, share ideas, and collaborate in English and Arabic."
    administration="NEIS Circle is administered by NEIS Students Sadat Branch: Eyad Ahmed, Abdelrahman Ahmed, Fatema Rateb, Bassant Asaad, and Reham Khaled."
    creator_line="NEIS Circle was created and developed collectively by a student team from the NEIS community as an independent student project."
    relationship_line="NEIS Circle is an independent, student-led project built for the student community of Nile Egyptian International Schools (NEIS). It is separate from the school's official administration systems and is not an official school portal or learning-management system."
    head=content.split("</head>",1)[0]
    body=content[content.find("<body>")+6:content.find("</body>")] if "<body>" in content and "</body>" in content else ""
    if canonical not in head or '<meta name="robots" content="index,follow,max-image-preview:large">' not in head: raise RuntimeError("ABOUT_CANONICAL_OR_INDEXING_CONTRACT_FAILED")
    if '<meta name="description" content="'+description+'">' not in head: raise RuntimeError("ABOUT_DESCRIPTION_CONTRACT_FAILED")
    if content.count(administration)!=1 or description not in body or creator_line not in body or relationship_line not in body: raise RuntimeError("ABOUT_PUBLIC_COPY_CONTRACT_FAILED")
    for feature in ["Discover","Connections","Circles","Messaging","Articles","Opportunities","Study Tools","Saved Library","Community Gallery","Timetable","Games","voice messages","English","Arabic"]:
        if feature not in body: raise RuntimeError("ABOUT_FEATURE_CONTRACT_FAILED:"+feature)
    excluded=["github","database","google sign-in","mobile number registration","phone number verification","login wall"]
    if any(term in content.lower() for term in excluded): raise RuntimeError("ABOUT_EXCLUDED_COPY_CONTRACT_FAILED")
    meta_description=re.search(r'<meta name="description" content="([^"]*)">',head)
    if not meta_description or any(name in meta_description.group(1) for name in ["Eyad Ahmed","Abdelrahman Ahmed","Fatema Rateb","Bassant Asaad","Reham Khaled"]): raise RuntimeError("ABOUT_ADMIN_NAMES_IN_DESCRIPTION")
    marker='<script type="application/ld+json">'
    if head.count(marker)!=1: raise RuntimeError("ABOUT_JSON_LD_MISSING")
    schema=json.loads(head.split(marker,1)[1].split("</script>",1)[0])
    graph=schema.get("@graph",[])
    organization=next((item for item in graph if item.get("@type")=="Organization"),None)
    website=next((item for item in graph if item.get("@type")=="WebSite"),None)
    page=next((item for item in graph if item.get("@type")=="AboutPage"),None)
    creator=next((item for item in graph if item.get("@type")=="Organization" and item.get("@id")=="https://neiscircle.site/#student-team"),None)
    expected_names=["Eyad Ahmed","Abdelrahman Ahmed","Fatema Rateb","Bassant Asaad","Reham Khaled"]
    if not organization or organization.get("@id")!="https://neiscircle.site/#organization" or [person.get("name") for person in organization.get("member",[])]!=expected_names: raise RuntimeError("ABOUT_ORGANIZATION_SCHEMA_CONTRACT_FAILED")
    if not creator or creator.get("name")!="NEIS Circle Student Team": raise RuntimeError("ABOUT_CREATOR_TEAM_SCHEMA_CONTRACT_FAILED")
    if not website or website.get("@id")!="https://neiscircle.site/#website" or website.get("publisher")!={"@id":organization.get("@id")} or website.get("creator")!={"@id":creator.get("@id")}: raise RuntimeError("ABOUT_WEBSITE_SCHEMA_CONTRACT_FAILED")
    if not page or page.get("@id")!="https://neiscircle.site/about#webpage" or page.get("mainEntity")!={"@id":website.get("@id")} or page.get("isPartOf")!={"@id":website.get("@id")} or page.get("creator")!={"@id":creator.get("@id")}: raise RuntimeError("ABOUT_WEBPAGE_SCHEMA_CONTRACT_FAILED")
    if '<link rel="alternate" type="text/plain" href="https://neiscircle.site/llms.txt"' not in head: raise RuntimeError("ABOUT_LLMS_ALTERNATE_LINK_MISSING")

def validate_public_sitemap(content):
    try:
        root=ET.fromstring(content)
    except ET.ParseError as error:
        raise RuntimeError("SITEMAP_XML_INVALID") from error
    locations=[element.text for element in root.iter() if element.tag.endswith("}loc")]
    if locations!=["https://neiscircle.site/","https://neiscircle.site/ai.html"]:
        raise RuntimeError("SITEMAP_MUST_LIST_HOMEPAGE_AND_AI_PROFILE")


def patch_about_caddy_routes(config):
    site_marker="neiscircle.site, www.neiscircle.site {"
    if config.count(site_marker)!=1:
        raise RuntimeError("PUBLIC_CADDY_SITE_BLOCK_AMBIGUOUS")
    site_start=config.index(site_marker)
    site_end=config.find("\n}\n",site_start)
    if site_end<0:
        raise RuntimeError("PUBLIC_CADDY_SITE_BLOCK_UNTERMINATED")
    before=config[:site_start]
    section=config[site_start:site_end]
    after=config[site_end:]

    # The public-pages release may already have installed the canonical
    # matcher/404 route. Validate its ordering and preserve it byte-for-byte.
    marker="@neis_hidden_public path /about* /team* /privacy* /assets/share-link/home-boys-original.jpg*"
    for hidden_path in ("/about*","/team*","/privacy*","/assets/share-link/home-boys-original.jpg*"):
        if hidden_path not in marker:
            raise RuntimeError("PUBLIC_CADDY_HIDDEN_PATH_MISSING:"+hidden_path)
    response="respond @neis_hidden_public 404"
    fallback="try_files {path} /index.html"
    if marker in section:
        marker_at=section.find(marker)
        response_at=section.find(response,marker_at)
        fallback_at=section.find(fallback,marker_at)
        server_at=section.find("file_server",fallback_at)
        if not (0 <= marker_at < response_at < fallback_at < server_at):
            raise RuntimeError("PUBLIC_CADDY_EXISTING_HIDE_ROUTE_INVALID")
        return config

    # Remove any older route-specific handlers before rebuilding the fallback
    # route. This handles both legacy handle blocks and simple redirects.
    lines=section.splitlines()
    cleaned=[]
    index=0
    while index<len(lines):
        line=lines[index]
        stripped=line.strip()
        route=re.match(r"^(?:handle|handle_path)\s+/(about|team|privacy|assets/share-link/home-boys-original\.jpg)(?:\*|\.html|/|\s|$)",stripped)
        redirect=re.match(r"^(?:rewrite|redir)\s+/(about|team|privacy|assets/share-link/home-boys-original\.jpg)(?:\*|\.html|/|\s|$)",stripped)
        if redirect:
            index+=1
            continue
        if route:
            depth=line.count("{")-line.count("}")
            index+=1
            while depth>0 and index<len(lines):
                depth+=lines[index].count("{")-lines[index].count("}")
                index+=1
            continue
        cleaned.append(line)
        index+=1

    # Find the real top-level SPA fallback directives in the site block.
    depth=0
    try_files=[]
    file_servers=[]
    for index,line in enumerate(cleaned):
        stripped=line.strip()
        if depth==1:
            if stripped.startswith("try_files "):
                try_files.append(index)
            if stripped=="file_server" or stripped.startswith("file_server "):
                file_servers.append(index)
        depth+=line.count("{")-line.count("}")

    if len(try_files)!=1 or len(file_servers)!=1:
        raise RuntimeError("PUBLIC_CADDY_SPA_HANDLERS_NOT_UNIQUE")
    try_index=try_files[0]
    server_index=file_servers[0]
    if server_index<=try_index:
        raise RuntimeError("PUBLIC_CADDY_SPA_HANDLER_ORDER_INVALID")
    if cleaned[try_index].strip()!=fallback or cleaned[server_index].strip()!="file_server":
        raise RuntimeError("PUBLIC_CADDY_SPA_HANDLER_SHAPE_UNEXPECTED")
    between=cleaned[try_index+1:server_index]
    if any(line.strip() and not line.strip().startswith("#") for line in between):
        raise RuntimeError("PUBLIC_CADDY_SPA_HANDLER_GAP_UNEXPECTED")

    indent=re.match(r"^\s*",cleaned[try_index]).group(0)
    inner=indent+"    "
    route_block=[
        indent+"route {",
        inner+marker,
        inner+response,
    ]
    route_block.extend(inner+line.strip() if line.strip() else "" for line in between)
    route_block.extend([inner+fallback,inner+"file_server",indent+"}"])
    cleaned[try_index:server_index+1]=route_block

    updated=before+"\n".join(cleaned)+after
    if updated==config:
        raise RuntimeError("PUBLIC_CADDY_HIDE_ROUTE_PATCH_NOOP")
    marker_at=updated.find(marker)
    response_at=updated.find(response,marker_at)
    fallback_at=updated.find(fallback,marker_at)
    server_at=updated.find("file_server",fallback_at)
    if not (0 <= marker_at < response_at < fallback_at < server_at):
        raise RuntimeError("PUBLIC_CADDY_HIDE_ROUTE_ORDER_INVALID")
    return updated


def normalize_frontend_overlay(content,live_source):
    pattern=re.compile(r"(/home/ubuntu/neis-frontend/releases/[^:\s]+)(?=:/srv/neis-circle\b)")
    matches=list(pattern.finditer(content))
    if len(matches)!=1:
        raise RuntimeError("OVERLAY_SOURCE_BIND_AMBIGUOUS")
    configured=Path(matches[0].group(1))
    if configured.parent!=RELEASES or not configured.is_dir():
        raise RuntimeError("OVERLAY_SOURCE_INVALID")
    if configured!=live_source:
        content=content[:matches[0].start(1)]+str(live_source)+content[matches[0].end(1):]
        print("FRONTEND_OVERLAY_REALIGNED_TO_LIVE_MOUNT=YES")
    return content


def patch_auth_profile(path):
    source=path.read_text()
    patches=[
      ("""state.profile={name:'',username:'',grade:'',branch:'',campus:'',bio:'',interests:'',role:'student'};""",
       """state.profile={name:'',username:'',grade:'',branch:'',campus:'',school_name:'NEIS',bio:'',interests:'',role:'student'};""", "initial_school"),
      ("""state.profile?.branch?.trim()""", """state.profile?.school_name?.trim()""", "profile_completion"),
      ("""select('onboarding_complete,full_name,username,grade,branch,campus,interests,role')""",
       """select('onboarding_complete,full_name,username,grade,branch,campus,school_name,interests,role')""", "profile_select"),
      ("""        campus:p.campus||'',
        interests:""", """        campus:p.campus||'',
        school_name:p.school_name||'NEIS',
        interests:""", "profile_state"),
      ("""select('onboarding_complete,username,grade,branch')""",
       """select('onboarding_complete,username,grade,branch,school_name')""", "retry_select"),
      ("""!!(p.username?.trim()&&p.grade?.trim()&&p.branch?.trim())""",
       """!!(p.username?.trim()&&p.grade?.trim()&&p.school_name?.trim())""", "retry_complete")
    ]
    for old,new,label in patches:
        if old in source:
            if source.count(old)!=1:
                raise RuntimeError("AUTH_PROFILE_PATCH_DUPLICATE:"+label)
            source=source.replace(old,new,1)
        elif new not in source:
            raise RuntimeError("AUTH_PROFILE_PATCH_ANCHOR_MISMATCH:"+label)
    if "state.profile?.school_name?.trim()" not in source or "school_name:p.school_name||'NEIS'" not in source:
        raise RuntimeError("AUTH_PROFILE_PATCH_VERIFY_FAILED")
    path.write_text(source)

def main():
    if not RUN_ID or not RUN_ID.replace("-","").isdigit(): raise RuntimeError("INVALID_RUN_ID")
    for name in ("index.html","about.html","sitemap.xml","03-auth-i18n.js","multi-school-v1.js","desktop-hover-rail-v1.js","20261129180000_multi_school_support.sql","20261202130000_university_status_cleanup.sql","neis-circle-voice-recorder-20261201-v4.css","styles/professional-circle-ux-v1.css","admin-members-directory-v1.js","05-social.js","06-image-editor.js","image-compression-v1.js","public/llms.txt","public/indexnow-key.txt","robots.txt","mobile/android/latest.json"):
        p=STAGE/name
        if not p.is_file() or p.is_symlink() or p.stat().st_size==0: raise RuntimeError("MISSING_STAGE_FILE:"+name)
    html=(STAGE/"index.html").read_text()
    js=(STAGE/"multi-school-v1.js").read_text()
    staged_auth=(STAGE/"03-auth-i18n.js").read_text()
    migration=(STAGE/"20261129180000_multi_school_support.sql").read_text()
    academic_migration=(STAGE/"20261202130000_university_status_cleanup.sql").read_text()
    if "scripts/multi-school-v1.js?v=20261206-theme-message-icon-v1" not in html or "scripts/05-social.js?v=20261206-profile-fallback-avatar-circle-v1" not in html or "scripts/06-image-editor.js?v=20261205-circle-cover-16x9-v1" not in html or "scripts/image-compression-v1.js?v=20261205-site-image-compression-v1" not in html or "styles/professional-circle-ux-v1.css?v=20261206-mobile-circle-profile-layout-v1" not in html or "styles/magnus-neis-v1.css?v=20261206-theme-accent-v1" not in html or "NEIS Circle" not in html: raise RuntimeError("INDEX_CONTRACT_FAILED")
    if "profile-message-icon" not in js or "background:var(--accent)!important;color:var(--primary-button-ink" not in js: raise RuntimeError("MESSAGE_ICON_THEME_CONTRACT_FAILED")
    compression_source=(STAGE/"image-compression-v1.js").read_text()
    cropper_source=(STAGE/"06-image-editor.js").read_text()
    circle_cover_css=(STAGE/"styles/professional-circle-ux-v1.css").read_text()
    if "window.compressImage=compressImage" not in compression_source or "installUploadBridge('uploadMedia','')" not in compression_source or "installUploadBridge('uploadRecord',null)" not in compression_source: raise RuntimeError("IMAGE_COMPRESSION_STAGE_CONTRACT_FAILED")
    if "image_decode_timeout" not in cropper_source or "encodeTimer" not in cropper_source: raise RuntimeError("CROPPER_TIMEOUT_STAGE_CONTRACT_FAILED")
    if "#view .circle-card-banner" not in circle_cover_css or "aspect-ratio:16 / 9!important" not in circle_cover_css or "object-fit:cover" not in circle_cover_css: raise RuntimeError("CIRCLE_COVER_CSS_STAGE_CONTRACT_FAILED")
    if "#view .luxury-profile-hero .profile-showcase-avatar" not in circle_cover_css or "clip-path: circle(50% at 50% 50%) !important" not in circle_cover_css: raise RuntimeError("PROFILE_FALLBACK_AVATAR_CIRCLE_CONTRACT_FAILED")
    staged_about=(STAGE/"about.html").read_text()
    validate_about_document(staged_about)
    staged_sitemap=(STAGE/"sitemap.xml").read_text()
    validate_public_sitemap(staged_sitemap)
    if "school_name" not in js or "All schools" not in js or "School / University" not in js: raise RuntimeError("SCRIPT_CONTRACT_FAILED")
    if "window.NEISAuthHooks" not in js or "window.NEISAuthHooks={" not in staged_auth or "school_name:p.school_name||'NEIS'" not in staged_auth: raise RuntimeError("AUTH_HOOK_SOURCE_CONTRACT_FAILED")
    staged_social=(STAGE/"05-social.js").read_text()
    if "profile-message-icon" not in staged_social or "profile-message-icon" not in js or "person-card-copy" not in staged_social or "person-card-copy" not in js or "person-tags-mobile" not in js: raise RuntimeError("PROFILE_CARD_TEXT_STACK_CONTRACT_FAILED")
    staged_llms=(STAGE/"public/llms.txt").read_text()
    validate_llms_document(staged_llms)
    indexnow_key=(STAGE/"public/indexnow-key.txt").read_text().strip()
    if not re.fullmatch(r"[a-f0-9]{32}",indexnow_key): raise RuntimeError("INDEXNOW_KEY_FORMAT_INVALID")
    robots=(STAGE/"robots.txt").read_text()
    validate_robots_document(robots)
    android_manifest=json.loads((STAGE/"mobile/android/latest.json").read_text())
    if not isinstance(android_manifest.get("tag_name"),str) or not isinstance(android_manifest.get("assets"),list): raise RuntimeError("ANDROID_UPDATE_MANIFEST_CONTRACT_FAILED")
    validate_public_metadata(html)
    if "add column if not exists school_name" not in migration: raise RuntimeError("MIGRATION_CONTRACT_FAILED")
    run(COMPOSE+["config","--quiet"],timeout=45)
    raw_inspect=json.loads(run(DOCKER+["inspect","supabase-caddy","--format","{{json .}}"]))
    inspect=raw_inspect[0] if isinstance(raw_inspect,list) else raw_inspect
    mounts=[Path(m["Source"]) for m in inspect.get("Mounts",[]) if m.get("Destination")=="/srv/neis-circle"]
    if len(mounts)!=1: raise RuntimeError("ACTIVE_FRONTEND_MOUNT_AMBIGUOUS")
    source=mounts[0]
    if not str(source).startswith(str(RELEASES)+"/") or not (source/"index.html").is_file(): raise RuntimeError("ACTIVE_FRONTEND_UNEXPECTED")
    old_overlay=normalize_frontend_overlay(OVERLAY.read_text(),source)
    caddy_file_mounts=[Path(m["Source"]) for m in inspect.get("Mounts",[]) if m.get("Destination")=="/etc/caddy/Caddyfile" and m.get("Type")=="bind"]
    if len(caddy_file_mounts)!=1 or not caddy_file_mounts[0].is_file(): raise RuntimeError("CADDYFILE_BIND_MOUNT_AMBIGUOUS")
    caddy_path=caddy_file_mounts[0]
    old_caddy=caddy_path.read_text()
    new_caddy=patch_about_caddy_routes(old_caddy)
    target=RELEASES/("multi-school-"+RUN_ID)
    if target.exists(): raise RuntimeError("TARGET_ALREADY_EXISTS")
    if UI_ONLY:
        print("DATABASE_UNCHANGED=TRUE")
    else:
        schema_ready=sql("""
          select
            exists(select 1 from information_schema.columns
              where table_schema='public' and table_name='profiles' and column_name='school_name'
                and data_type='text' and is_nullable='NO' and column_default like '%NEIS%')
            and exists(select 1 from pg_constraint
              where conname='profiles_school_name_length_check' and convalidated)
            and to_regclass('public.profiles_school_name_lower_idx') is not null
            and to_regprocedure('public.global_search(text,integer)') is not null
        """)=="t"
        if schema_ready:
            # The additive migration has already been applied and verified. Do not
            # take another full database dump or issue any database writes for a UI-only update.
            print("MULTI_SCHOOL_SCHEMA=ALREADY_VERIFIED")
        else:
            db_size=int(sql("select pg_database_size('postgres')"))
            if shutil.disk_usage(BACKUPS).free < int(db_size*1.3)+536870912: raise RuntimeError("INSUFFICIENT_BACKUP_SPACE")
            backup=BACKUPS/("multi-school-db-"+RUN_ID)
            backup.mkdir(mode=0o700)
            dump=backup/"pre-multi-school.dump"
            with dump.open("wb") as out:
                p=subprocess.run(COMPOSE+["exec","-T","-u","postgres","db","pg_dump","-U","postgres","-d","postgres","--format=custom","--no-owner","--no-acl"],stdout=out,stderr=subprocess.PIPE,timeout=240)
            if p.returncode or not dump.is_file() or dump.stat().st_size==0: raise RuntimeError("DATABASE_BACKUP_FAILED")
            check=subprocess.run(COMPOSE+["exec","-T","-u","postgres","db","pg_restore","--list"],stdin=dump.open("rb"),stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=90)
            if check.returncode: raise RuntimeError("DATABASE_BACKUP_VERIFY_FAILED")
            digest=hashlib.sha256(dump.read_bytes()).hexdigest()
            (backup/"SHA256").write_text(digest+"  pre-multi-school.dump\n")
            os.chmod(dump,0o600);os.chmod(backup/"SHA256",0o600)
            print("MULTI_SCHOOL_DB_BACKUP=VERIFIED_PRIVATE")
            run(COMPOSE+["exec","-T","db","psql","-X","-v","ON_ERROR_STOP=1","--single-transaction","-U","postgres","-d","postgres"],data=migration.encode(),timeout=120)
            verified=sql("select data_type='text' and is_nullable='NO' and column_default like '%NEIS%' from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='school_name'")
            if verified!="t": raise RuntimeError("MULTI_SCHOOL_SCHEMA_VERIFY_FAILED")
            print("MULTI_SCHOOL_SCHEMA=VERIFIED")
        # Back up the profiles table privately before normalizing existing university-year values.
        profile_backup=BACKUPS/("academic-status-profiles-"+RUN_ID)
        profile_backup.mkdir(mode=0o700)
        dump=profile_backup/"profiles-before-status-normalization.dump"
        with dump.open("wb") as out:
            p=subprocess.run(COMPOSE+["exec","-T","-u","postgres","db","pg_dump","-U","postgres","-d","postgres","--format=custom","--no-owner","--no-acl","--table=public.profiles"],stdout=out,stderr=subprocess.PIPE,timeout=180)
        if p.returncode or not dump.is_file() or dump.stat().st_size==0: raise RuntimeError("ACADEMIC_STATUS_BACKUP_FAILED")
        check=subprocess.run(COMPOSE+["exec","-T","-u","postgres","db","pg_restore","--list"],stdin=dump.open("rb"),stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=90)
        if check.returncode: raise RuntimeError("ACADEMIC_STATUS_BACKUP_VERIFY_FAILED")
        digest=hashlib.sha256(dump.read_bytes()).hexdigest()
        (profile_backup/"SHA256").write_text(digest+"  profiles-before-status-normalization.dump\n")
        os.chmod(dump,0o600);os.chmod(profile_backup/"SHA256",0o600)
        print("ACADEMIC_STATUS_PROFILES_BACKUP=VERIFIED_PRIVATE")
        run(COMPOSE+["exec","-T","db","psql","-X","-v","ON_ERROR_STOP=1","--single-transaction","-U","postgres","-d","postgres"],data=academic_migration.encode(),timeout=120)
        remaining=sql("select count(*) from public.profiles where lower(btrim(coalesce(grade,''))) ~ '^year[[:space:]]*[0-9]+$' or lower(btrim(coalesce(grade,'')))='postgraduate'")
        if remaining!="0": raise RuntimeError("ACADEMIC_STATUS_NORMALIZATION_VERIFY_FAILED")
        print("ACADEMIC_YEAR_PROFILES=UNDERGRADUATE")
    tmp=Path(str(target)+".building")
    shutil.copytree(source,tmp)
    for hidden_page in ("about.html","team.html","privacy.html"):
        (tmp/hidden_page).unlink(missing_ok=True)
    (tmp/"assets/share-link/home-boys-original.jpg").unlink(missing_ok=True)
    shutil.copy2(STAGE/"index.html",tmp/"index.html")
    shutil.copy2(STAGE/"sitemap.xml",tmp/"sitemap.xml")
    shutil.copy2(STAGE/"robots.txt",tmp/"robots.txt")
    (tmp/"mobile/android").mkdir(parents=True,exist_ok=True)
    shutil.copy2(STAGE/"mobile/android/latest.json",tmp/"mobile/android/latest.json")
    # Retain public/llms.txt and expose the same document directly at /llms.txt.
    (tmp/"public").mkdir(parents=True,exist_ok=True)
    shutil.copy2(STAGE/"public/llms.txt",tmp/"public/llms.txt")
    shutil.copy2(STAGE/"public/llms.txt",tmp/"llms.txt")
    shutil.copy2(STAGE/"public/indexnow-key.txt",tmp/"public/indexnow-key.txt")
    shutil.copy2(STAGE/"public/indexnow-key.txt",tmp/"indexnow-key.txt")
    shutil.copy2(STAGE/"multi-school-v1.js",tmp/"scripts/multi-school-v1.js")
    shutil.copy2(STAGE/"05-social.js",tmp/"scripts/05-social.js")
    shutil.copy2(STAGE/"06-image-editor.js",tmp/"scripts/06-image-editor.js")
    shutil.copy2(STAGE/"image-compression-v1.js",tmp/"scripts/image-compression-v1.js")
    shutil.copy2(STAGE/"admin-members-directory-v1.js",tmp/"scripts/admin-members-directory-v1.js")
    shutil.copy2(STAGE/"neis-circle-voice-recorder-20261201-v4.css",tmp/"styles/neis-circle-voice-recorder-20261201-v4.css")
    (tmp/"styles").mkdir(parents=True,exist_ok=True)
    shutil.copy2(STAGE/"styles/professional-circle-ux-v1.css",tmp/"styles/professional-circle-ux-v1.css")
    shutil.copy2(STAGE/"desktop-hover-rail-v1.js",tmp/"scripts/desktop-hover-rail-v1.js")
    auth_path=tmp/"scripts/03-auth-i18n.js"
    auth_source=auth_path.read_text()
    if "window.NEISAuthHooks" not in auth_source:
        anchor="const v3Load=loadLiveData;"
        if auth_source.count(anchor)!=1: raise RuntimeError("AUTH_HOOK_PATCH_ANCHOR_MISMATCH")
        hook_start=staged_auth.find("window.NEISAuthHooks={")
        hook_end=staged_auth.find("};",hook_start)
        if hook_start<0 or hook_end<0: raise RuntimeError("AUTH_HOOK_SOURCE_INVALID")
        hooks=staged_auth[hook_start:hook_end+2]+chr(10)
        auth_source=auth_source.replace(anchor,hooks+anchor,1)
        auth_path.write_text(auth_source)
    patch_auth_profile(auth_path)
    if "window.NEISAuthHooks" not in auth_path.read_text(): raise RuntimeError("AUTH_HOOK_PATCH_VERIFY_FAILED")
    if not (tmp/"scripts/multi-school-v1.js").is_file(): raise RuntimeError("FRONTEND_ASSET_COPY_FAILED")
    tmp.rename(target)
    # The staging directory always exists, even when the schema is already verified and no DB backup is needed.
    overlay_backup=STAGE/"frontend-overlay.before"
    caddy_backup=STAGE/"Caddyfile.before-about-route"
    shutil.copy2(OVERLAY,overlay_backup)
    shutil.copy2(caddy_path,caddy_backup)
    os.chmod(caddy_backup,0o600)
    caddy_changed=False
    OVERLAY.write_text(old_overlay.replace(str(source),str(target),1))
    try:
        if new_caddy!=old_caddy:
            caddy_path.write_text(new_caddy)
            caddy_changed=True
            run(DOCKER+["exec","supabase-caddy","caddy","validate","--config","/etc/caddy/Caddyfile"],timeout=50)
        run(COMPOSE+["config","--quiet"],timeout=45)
        run(COMPOSE+["up","-d","--no-deps","caddy"],timeout=165)
        if caddy_changed:
            run(COMPOSE+["restart","caddy"],timeout=120)
        raw_live=json.loads(run(DOCKER+["inspect","supabase-caddy","--format","{{json .}}"]))
        live=raw_live[0] if isinstance(raw_live,list) else raw_live
        live_mounts=[Path(m["Source"]) for m in live.get("Mounts",[]) if m.get("Destination")=="/srv/neis-circle"]
        if live_mounts!=[target]: raise RuntimeError("CADDY_MOUNT_VERIFY_FAILED")
        cid=run(COMPOSE+["ps","-q","caddy"])
        live_html=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/index.html"])
        live_robots=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/robots.txt"])
        live_android_manifest=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/mobile/android/latest.json"])
        live_llms=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/llms.txt"])
        live_public_llms=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/public/llms.txt"])
        live_indexnow_key=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/indexnow-key.txt"]).strip()
        live_public_indexnow_key=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/public/indexnow-key.txt"]).strip()
        live_js=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/multi-school-v1.js"])
        live_social=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/05-social.js"])
        live_cropper=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/06-image-editor.js"])
        live_compression=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/image-compression-v1.js"])
        live_admin_members=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/admin-members-directory-v1.js"])
        live_rail=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/desktop-hover-rail-v1.js"])
        live_auth=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/03-auth-i18n.js"])
        live_sitemap=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/sitemap.xml"])
        live_caddy=run(DOCKER+["exec",cid,"cat","/etc/caddy/Caddyfile"])
        live_voice_css=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/styles/neis-circle-voice-recorder-20261201-v4.css"])
        validate_public_sitemap(live_sitemap)
        hidden_marker="@neis_hidden_public path /about* /team* /privacy* /assets/share-link/home-boys-original.jpg*"
        hidden_response="respond @neis_hidden_public 404"
        hidden_fallback="try_files {path} /index.html"
        if hidden_marker in live_caddy:
            marker_at=live_caddy.find(hidden_marker)
            response_at=live_caddy.find(hidden_response,marker_at)
            fallback_at=live_caddy.find(hidden_fallback,marker_at)
            server_at=live_caddy.find("file_server",fallback_at)
            if not (0 <= marker_at < response_at < fallback_at < server_at):
                raise RuntimeError("LIVE_PUBLIC_PAGE_404_ROUTE_VERIFY_FAILED")
        else:
            required_hidden_routes=["handle "+route+" {" for route in ("/about*","/team*","/privacy*","/assets/share-link/home-boys-original.jpg*")]
            if any(route not in live_caddy for route in required_hidden_routes) or live_caddy.count("respond 404")<4:
                raise RuntimeError("LIVE_PUBLIC_PAGE_404_ROUTE_VERIFY_FAILED")
        for hidden_file in ("about.html","team.html","privacy.html","assets/share-link/home-boys-original.jpg"):
            exists=subprocess.run(DOCKER+["exec",cid,"sh","-c","test ! -e /srv/neis-circle/"+hidden_file],capture_output=True,timeout=20)
            if exists.returncode:
                raise RuntimeError("LIVE_HIDDEN_PUBLIC_FILE_PRESENT:"+hidden_file)
        validate_public_metadata(live_html)
        validate_llms_document(live_llms)
        if live_llms!=live_public_llms: raise RuntimeError("LIVE_LLMS_TXT_MISMATCH")
        if live_indexnow_key!=indexnow_key or live_public_indexnow_key!=indexnow_key: raise RuntimeError("LIVE_INDEXNOW_KEY_MISMATCH")
        validate_robots_document(live_robots)
        live_manifest=json.loads(live_android_manifest)
        if not isinstance(live_manifest.get("tag_name"),str) or not isinstance(live_manifest.get("assets"),list): raise RuntimeError("LIVE_ANDROID_MANIFEST_VERIFY_FAILED")
        if "scripts/multi-school-v1.js?v=20261206-theme-message-icon-v1" not in live_html or "scripts/05-social.js?v=20261206-profile-fallback-avatar-circle-v1" not in live_html or "scripts/06-image-editor.js?v=20261205-circle-cover-16x9-v1" not in live_html or "scripts/image-compression-v1.js?v=20261205-site-image-compression-v1" not in live_html or "window.compressImage=compressImage" not in live_compression or "image_decode_timeout" not in live_cropper or "profile-message-icon" not in live_social or "person-card-copy" not in live_social or "person-card-copy" not in live_js or "person-tags-mobile" not in live_js or "scripts/desktop-hover-rail-v1.js?v=20261129-nav-stability" not in live_html or "releaseTransientExpansion" not in live_rail or "localStorage.removeItem(KEY)" not in live_rail or "All schools" not in live_js or "window.NEISAuthHooks" not in live_auth or "school_name:p.school_name||'NEIS'" not in live_auth or "state.profile?.school_name?.trim()" not in live_auth or "translateY(-6px)" not in live_voice_css or "Grade / university status" not in live_admin_members: raise RuntimeError("LIVE_ASSET_VERIFY_FAILED")
        print("MULTI_SCHOOL_FRONTEND=ACTIVE")
    except Exception:
        OVERLAY.write_text(old_overlay)
        if caddy_changed:
            caddy_path.write_text(old_caddy)
        try:
            run(COMPOSE+["up","-d","--no-deps","caddy"],timeout=165)
            if caddy_changed:
                run(COMPOSE+["restart","caddy"],timeout=120)
        except Exception:
            pass
        raise
    print("MULTI_SCHOOL_RELEASE=PASS")
    print("OTHER_SERVICES=UNCHANGED")
    print("AUTH_AND_STORAGE=UNCHANGED")

if __name__=="__main__":
    try: main()
    except Exception as error:
        print("MULTI_SCHOOL_RELEASE=FAILED:"+str(error),file=sys.stderr)
        sys.exit(1)
