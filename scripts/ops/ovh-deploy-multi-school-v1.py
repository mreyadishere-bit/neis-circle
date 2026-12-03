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
    description="NEIS Circle is an independent student community platform built for Nile Egyptian International Schools (NEIS) students to connect, join interest-based circles, share articles, and collaborate."
    author_meta='<meta name="author" content="NEIS Circle Student Team" />'
    tags=['<meta name="description" content="'+description+'">',author_meta]
    if any(tag not in head for tag in tags): raise RuntimeError("PUBLIC_SEO_META_CONTRACT_FAILED")
    if 'property="og:' in head.lower() or 'name="twitter:' in head.lower(): raise RuntimeError("SOCIAL_PREVIEW_META_MUST_BE_ABSENT")
    marker='<script type="application/ld+json">'
    if head.count(marker)!=1: raise RuntimeError("JSON_LD_SCRIPT_CONTRACT_FAILED")
    schema=json.loads(head.split(marker,1)[1].split("</script>",1)[0])
    graph=schema.get("@graph",[])
    organization=next((item for item in graph if item.get("@type")=="Organization"),None)
    website=next((item for item in graph if item.get("@type")=="WebSite"),None)
    creator=next((item for item in graph if item.get("@type")=="Organization" and item.get("@id")=="https://neiscircle.site/#student-team"),None)
    about_page=next((item for item in graph if item.get("@type")=="AboutPage" and item.get("@id")=="https://neiscircle.site/about#webpage"),None)
    if not organization or not website or organization.get("name")!="NEIS Students Sadat Branch": raise RuntimeError("JSON_LD_ENTITIES_CONTRACT_FAILED")
    names=["Eyad Ahmed","Abdelrahman Ahmed","Fatema Rateb","Bassant Asaad","Reham Khaled"]
    members=organization.get("member",[])
    if [m.get("name") for m in members]!=names or any(m.get("jobTitle")!="Administrator" for m in members): raise RuntimeError("JSON_LD_ADMIN_MEMBERS_CONTRACT_FAILED")
    if not creator or creator.get("name")!="NEIS Circle Student Team" or website.get("creator")!={"@id":creator.get("@id")}: raise RuntimeError("JSON_LD_CREATOR_TEAM_CONTRACT_FAILED")
    if not website or website.get("name")!="NEIS Circle" or website.get("url")!="https://neiscircle.site/" or website.get("publisher")!={"@id":organization.get("@id")} or website.get("maintainer")!={"@id":organization.get("@id")}: raise RuntimeError("JSON_LD_ORGANIZATION_LINK_CONTRACT_FAILED")
    if not about_page or website.get("hasPart")!={"@id":about_page.get("@id")} or about_page.get("isPartOf")!={"@id":website.get("@id")} or about_page.get("creator")!={"@id":creator.get("@id")}: raise RuntimeError("JSON_LD_ABOUT_LINK_CONTRACT_FAILED")
    if '<link rel="about" href="https://neiscircle.site/about">' not in head or '<link rel="alternate" type="text/plain" href="https://neiscircle.site/llms.txt"' not in head: raise RuntimeError("HOMEPAGE_ABOUT_LINK_CONTRACT_FAILED")
    if '<a href="/about" rel="help">About NEIS Circle</a>' not in document: raise RuntimeError("HOMEPAGE_CRAWLABLE_ABOUT_ANCHOR_MISSING")
    website_description=website.get("description","")
    for feature in ["Discover","Connections","Circles","Messaging","Articles","Opportunities","Study Tools","Saved Library","Community Gallery","Timetable","Games","voice messages","English","Arabic"]:
        if feature not in website_description: raise RuntimeError("JSON_LD_FEATURE_CONTRACT_FAILED:"+feature)
    public_text=" ".join([description,website_description,organization.get("description","")]).lower()
    excluded=["github","repository","database","backend","google sign-in","login wall","phone number verification"]
    if any(term in public_text for term in excluded): raise RuntimeError("PUBLIC_SEO_EXCLUSION_CONTRACT_FAILED")

def validate_llms_document(content):
    required=[
      "NEIS Circle is an independent, student-built online community platform for students of Nile Egyptian International Schools (NEIS).",
      "Creator: NEIS Circle Student Team.",
      "NEIS Circle was created and developed collectively by a student team from the NEIS community as an independent student project.",
      "NEIS Circle is an independent, student-led project built for the student community of Nile Egyptian International Schools (NEIS).",
      "Official About page: https://neiscircle.site/about",
      "NEIS Circle is administered by NEIS Students Sadat Branch: Eyad Ahmed, Abdelrahman Ahmed, Fatema Rateb, Bassant Asaad, and Reham Khaled."
    ]
    if any(value not in content for value in required): raise RuntimeError("LLMS_TXT_CONTRACT_FAILED")
    for feature in ["Discover","Connections","Circles","Messaging","Articles","Opportunities","Study Tools","Saved Library","Community Gallery","Timetable","Games","voice messages","English","Arabic"]:
        if feature not in content: raise RuntimeError("LLMS_TXT_FEATURE_CONTRACT_FAILED:"+feature)
    excluded=["github","repository","database","backend","google sign-in","login wall","phone number verification"]
    if any(term in content.lower() for term in excluded): raise RuntimeError("LLMS_TXT_EXCLUSION_CONTRACT_FAILED")

def validate_robots_document(content):
    normalized=content.replace("\r\n","\n").strip()
    groups=[group for group in normalized.split("\n\n") if group.startswith("User-agent:")]
    if not groups: raise RuntimeError("ROBOTS_CRAWLER_CONTRACT_FAILED")
    required=["Allow: /","Allow: /llms.txt","Allow: /public/llms.txt","Disallow: /login","Disallow: /signin","Disallow: /auth","Disallow: /api"]
    for group in groups:
        if any(rule not in group for rule in required): raise RuntimeError("ROBOTS_ROUTE_CONTRACT_FAILED:"+group.splitlines()[0])
    for bot in ["Googlebot","Bingbot","GPTBot","OAI-SearchBot","ChatGPT-User","ClaudeBot","Claude-SearchBot","Claude-User","PerplexityBot","Perplexity-User","Applebot","Meta-WebIndexer","Meta-ExternalFetcher"]:
        if "User-agent: "+bot not in normalized: raise RuntimeError("ROBOTS_BOT_CONTRACT_FAILED:"+bot)
    if "Sitemap: https://neiscircle.site/sitemap.xml" not in normalized: raise RuntimeError("ROBOTS_SITEMAP_CONTRACT_FAILED")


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
    if locations.count("https://neiscircle.site/")!=1 or locations.count("https://neiscircle.site/about")!=1: raise RuntimeError("SITEMAP_REQUIRED_URLS_MISSING")
    if "https://neiscircle.site/about.html" in locations: raise RuntimeError("SITEMAP_OLD_ABOUT_URL_PRESENT")
    for loc in ["https://neiscircle.site/","https://neiscircle.site/about"]:
        url_node=next((node for node in root if any(child.tag.endswith("}loc") and child.text==loc for child in node)),None)
        if url_node is None or not any(child.tag.endswith("}lastmod") and child.text=="2026-12-02" for child in url_node): raise RuntimeError("SITEMAP_LASTMOD_MISSING:"+loc)


def patch_about_caddy_routes(config):
    site_marker="neiscircle.site, www.neiscircle.site {"
    if config.count(site_marker)!=1: raise RuntimeError("ABOUT_CADDY_SITE_BLOCK_AMBIGUOUS")
    site_start=config.index(site_marker)
    site_end=config.find("\n}\n",site_start)
    if site_end<0: raise RuntimeError("ABOUT_CADDY_SITE_BLOCK_UNTERMINATED")
    site=config[site_start:site_end]
    routes=[
        ("about","  handle /about {\n    rewrite * /about.html\n    file_server\n  }"),
        ("html","  handle /about.html {\n    redir /about 301\n  }"),
        ("slash","  handle /about/ {\n    redir /about 301\n  }")
    ]
    direct_routes=["redir /about.html /about 301","redir /about/ /about 301","rewrite /about /about.html"]
    if all(route in site for route in direct_routes): return config
    if any(route in site for route in direct_routes) or any(route in site for _,route in routes):
        raise RuntimeError("ABOUT_CADDY_ROUTE_PARTIALLY_CONFIGURED")
    lines=site.splitlines(True)
    fallback_index=None
    fallback_indent=None
    for index in range(len(lines)-1,-1,-1):
        line=lines[index]
        if line.strip()!="handle {": continue
        indent=len(line)-len(line.lstrip())
        for end in range(index+1,len(lines)):
            closing=lines[end]
            if closing.strip()=="}" and len(closing)-len(closing.lstrip())==indent:
                block="".join(lines[index:end+1])
                if "try_files " in block and "/index.html" in block and "file_server" in block:
                    fallback_index=index
                    fallback_indent=indent
                break
        if fallback_index is not None: break
    if fallback_index is not None:
        indent=" "*fallback_indent
        route_text="".join(
            indent+block.replace("\n", "\n"+indent) + "\n"
            for _,block in routes
        )
        lines.insert(fallback_index,route_text)
        updated_site="".join(lines)
    else:
        root_line="  root * /srv/neis-circle"
        if site.count(root_line)!=1 or "try_files " not in site or "file_server" not in site:
            raise RuntimeError("ABOUT_CADDY_FALLBACK_LAYOUT_UNSUPPORTED")
        route_text="  redir /about.html /about 301\n  redir /about/ /about 301\n  rewrite /about /about.html\n"
        updated_site=site.replace(root_line,root_line+"\n"+route_text.rstrip("\n"),1)
    if updated_site==site: raise RuntimeError("ABOUT_CADDY_ROUTE_PATCH_NOOP")
    return config[:site_start]+updated_site+config[site_end:]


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
    for name in ("index.html","about.html","sitemap.xml","03-auth-i18n.js","02-content-admin.js","i18n-locale-core-v1.js","multi-school-v1.js","desktop-hover-rail-v1.js","20261129180000_multi_school_support.sql","20261202130000_university_status_cleanup.sql","neis-circle-voice-recorder-20261201-v4.css","admin-members-directory-v1.js","05-social.js","articles-v27.js","notifications-v174.js","language-quality-v1.js","public/llms.txt","public/indexnow-key.txt","robots.txt","mobile/android/latest.json"):
        p=STAGE/name
        if not p.is_file() or p.is_symlink() or p.stat().st_size==0: raise RuntimeError("MISSING_STAGE_FILE:"+name)
    html=(STAGE/"index.html").read_text()
    js=(STAGE/"multi-school-v1.js").read_text()
    staged_auth=(STAGE/"03-auth-i18n.js").read_text()
    migration=(STAGE/"20261129180000_multi_school_support.sql").read_text()
    academic_migration=(STAGE/"20261202130000_university_status_cleanup.sql").read_text()
    if "scripts/i18n-locale-core-v1.js?v=20261203-i18n-ar-v1" not in html or "scripts/multi-school-v1.js?v=i18n-ar-v1" not in html or "scripts/05-social.js?v=i18n-ar-v1" not in html or "NEIS Circle" not in html: raise RuntimeError("INDEX_CONTRACT_FAILED")
    staged_about=(STAGE/"about.html").read_text()
    validate_about_document(staged_about)
    staged_sitemap=(STAGE/"sitemap.xml").read_text()
    validate_public_sitemap(staged_sitemap)
    if "school_name" not in js or "All schools" not in js or "School / University" not in js: raise RuntimeError("SCRIPT_CONTRACT_FAILED")
    if "window.NEISAuthHooks" not in js or "window.NEISAuthHooks={" not in staged_auth or "school_name:p.school_name||'NEIS'" not in staged_auth: raise RuntimeError("AUTH_HOOK_SOURCE_CONTRACT_FAILED")
    staged_social=(STAGE/"05-social.js").read_text()
    staged_locale=(STAGE/"i18n-locale-core-v1.js").read_text()
    if "formatGrade" not in staged_locale or "formatBranch" not in staged_locale or "formatNotification" not in staged_locale: raise RuntimeError("ARABIC_LOCALE_HELPERS_INVALID")
    if "profile-message-icon" not in staged_social or "profile-message-icon" not in js or "person-card-copy" not in staged_social or "person-card-copy" not in js or "person-tags-mobile" not in js: raise RuntimeError("PROFILE_CARD_TEXT_STACK_CONTRACT_FAILED")
    staged_llms=(STAGE/"public/llms.txt").read_text()
    validate_llms_document(staged_llms)
    indexnow_key=(STAGE/"public/indexnow-key.txt").read_text().strip()
    if not re.fullmatch(r"[a-f0-9]{32}",indexnow_key): raise RuntimeError("INDEXNOW_KEY_FORMAT_INVALID")
    robots=(STAGE/"robots.txt").read_text()
    validate_robots_document(robots)
    validate_public_metadata(html)
    android_manifest=json.loads((STAGE/"mobile/android/latest.json").read_text())
    if not isinstance(android_manifest.get("tag_name"),str) or not isinstance(android_manifest.get("assets"),list): raise RuntimeError("ANDROID_UPDATE_MANIFEST_CONTRACT_FAILED")
    author_meta='<meta name="author" content="NEIS Circle Student Team" />'
    if author_meta not in html or 'type="application/ld+json"' not in html or any(name not in html for name in ["Eyad Ahmed","Abdelrahman Ahmed","Fatema Rateb","Bassant Asaad","Reham Khaled"]): raise RuntimeError("ADMIN_METADATA_CONTRACT_FAILED")
    if "add column if not exists school_name" not in migration: raise RuntimeError("MIGRATION_CONTRACT_FAILED")
    run(COMPOSE+["config","--quiet"],timeout=45)
    raw_inspect=json.loads(run(DOCKER+["inspect","supabase-caddy","--format","{{json .}}"]))
    inspect=raw_inspect[0] if isinstance(raw_inspect,list) else raw_inspect
    mounts=[Path(m["Source"]) for m in inspect.get("Mounts",[]) if m.get("Destination")=="/srv/neis-circle"]
    if len(mounts)!=1: raise RuntimeError("ACTIVE_FRONTEND_MOUNT_AMBIGUOUS")
    source=mounts[0]
    if not str(source).startswith(str(RELEASES)+"/") or not (source/"index.html").is_file(): raise RuntimeError("ACTIVE_FRONTEND_UNEXPECTED")
    old_overlay=OVERLAY.read_text()
    if old_overlay.count(str(source))!=1: raise RuntimeError("OVERLAY_SOURCE_MISMATCH")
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
    shutil.copy2(STAGE/"index.html",tmp/"index.html")
    shutil.copy2(STAGE/"about.html",tmp/"about.html")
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
    shutil.copy2(STAGE/"i18n-locale-core-v1.js",tmp/"scripts/i18n-locale-core-v1.js")
    shutil.copy2(STAGE/"02-content-admin.js",tmp/"scripts/02-content-admin.js")
    shutil.copy2(STAGE/"multi-school-v1.js",tmp/"scripts/multi-school-v1.js")
    shutil.copy2(STAGE/"05-social.js",tmp/"scripts/05-social.js")
    shutil.copy2(STAGE/"articles-v27.js",tmp/"scripts/articles-v27.js")
    shutil.copy2(STAGE/"notifications-v174.js",tmp/"scripts/social/notifications-v174.js")
    shutil.copy2(STAGE/"language-quality-v1.js",tmp/"scripts/language-quality-v1.js")
    shutil.copy2(STAGE/"admin-members-directory-v1.js",tmp/"scripts/admin-members-directory-v1.js")
    shutil.copy2(STAGE/"neis-circle-voice-recorder-20261201-v4.css",tmp/"styles/neis-circle-voice-recorder-20261201-v4.css")
    shutil.copy2(STAGE/"desktop-hover-rail-v1.js",tmp/"scripts/desktop-hover-rail-v1.js")
    auth_path=tmp/"scripts/03-auth-i18n.js"
    shutil.copy2(STAGE/"03-auth-i18n.js",auth_path)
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
        live_admin_members=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/admin-members-directory-v1.js"])
        live_rail=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/desktop-hover-rail-v1.js"])
        live_auth=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/scripts/03-auth-i18n.js"])
        live_about=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/about.html"])
        live_sitemap=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/sitemap.xml"])
        live_caddy=run(DOCKER+["exec",cid,"cat","/etc/caddy/Caddyfile"])
        live_voice_css=run(DOCKER+["exec",cid,"cat","/srv/neis-circle/styles/neis-circle-voice-recorder-20261201-v4.css"])
        validate_about_document(live_about)
        validate_public_sitemap(live_sitemap)
        required_about_routes=["redir /about.html /about 301","redir /about/ /about 301","rewrite /about /about.html"]
        if any(route not in live_caddy for route in required_about_routes):
            route_lines=[line.strip() for line in live_caddy.splitlines() if any(token in line for token in ["about","redir","rewrite","try_files","root * /srv/neis-circle"])]
            print("LIVE_ABOUT_CADDY_ROUTE_LINES="+repr(route_lines))
            raise RuntimeError("LIVE_ABOUT_CADDY_ROUTE_VERIFY_FAILED")
        validate_public_metadata(live_html)
        validate_llms_document(live_llms)
        if live_llms!=live_public_llms: raise RuntimeError("LIVE_LLMS_TXT_MISMATCH")
        if live_indexnow_key!=indexnow_key or live_public_indexnow_key!=indexnow_key: raise RuntimeError("LIVE_INDEXNOW_KEY_MISMATCH")
        validate_robots_document(live_robots)
        live_manifest=json.loads(live_android_manifest)
        if not isinstance(live_manifest.get("tag_name"),str) or not isinstance(live_manifest.get("assets"),list): raise RuntimeError("LIVE_ANDROID_MANIFEST_VERIFY_FAILED")
        if "scripts/multi-school-v1.js?v=2.6-mobile-tablet-profile-text-stack" not in live_html or "scripts/05-social.js?v=20261202-profile-card-text-stack" not in live_html or "profile-message-icon" not in live_social or "person-card-copy" not in live_social or "person-card-copy" not in live_js or "person-tags-mobile" not in live_js or "scripts/desktop-hover-rail-v1.js?v=20261129-nav-stability" not in live_html or "releaseTransientExpansion" not in live_rail or "localStorage.removeItem(KEY)" not in live_rail or "All schools" not in live_js or "window.NEISAuthHooks" not in live_auth or "school_name:p.school_name||'NEIS'" not in live_auth or "state.profile?.school_name?.trim()" not in live_auth or "translateY(-6px)" not in live_voice_css or "Grade / university status" not in live_admin_members: raise RuntimeError("LIVE_ASSET_VERIFY_FAILED")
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
