#!/usr/bin/env python3
"""Read-only Gallery image URL audit; never edits database or Storage."""
import json,re,subprocess,urllib.request,urllib.error
from urllib.parse import urlparse,unquote

ROOT="/home/ubuntu/neis-supabase"
DOCKER=["sudo","-n","/usr/bin/docker"]
FILES=("docker-compose.yml","docker-compose.security.yml","docker-compose.caddy.yml","docker-compose.frontend-public.yml","docker-compose.auth-public-direct.yml")
COMPOSE=DOCKER+["compose"]+[v for f in FILES for v in ("-f",ROOT+"/"+f)]

def query(sql):
    p=subprocess.run(COMPOSE+["exec","-T","db","psql","-X","-U","postgres","-d","postgres","-Atqc",sql],cwd=ROOT,text=True,capture_output=True,timeout=40)
    if p.returncode:
        raise RuntimeError("READONLY_SQL_FAILED_"+str(p.returncode))
    return json.loads(p.stdout.strip() or "[]")

def check_url(url):
    if not url or not str(url).strip():
        return "EMPTY"
    url=str(url).strip()
    parsed=urlparse(url)
    if parsed.scheme!="https" or not parsed.hostname:
        return "INVALID_URL"
    if parsed.hostname not in ("neiscircle.site","supabase.neiscircle.site") and not parsed.hostname.endswith(".supabase.co"):
        return "UNEXPECTED_HOST"
    try:
        request=urllib.request.Request(url,method="HEAD",headers={"User-Agent":"NEIS-Gallery-ReadOnly-Audit/1.0","Accept":"image/*"})
        with urllib.request.urlopen(request,timeout=12) as response:
            return "HTTP_"+str(response.status) if 200<=response.status<300 else "HTTP_"+str(response.status)
    except urllib.error.HTTPError as error:
        if error.code not in (400,403,405,501):
            return "HTTP_"+str(error.code)
    except Exception:
        pass
    try:
        request=urllib.request.Request(url,headers={"User-Agent":"NEIS-Gallery-ReadOnly-Audit/1.0","Accept":"image/*","Range":"bytes=0-0"})
        with urllib.request.urlopen(request,timeout=12) as response:
            return "HTTP_"+str(response.status) if 200<=response.status<400 else "HTTP_"+str(response.status)
    except urllib.error.HTTPError as error:
        return "HTTP_"+str(error.code)
    except Exception as error:
        return "NETWORK_"+type(error).__name__.upper()

def main():
    rows=query("""select coalesce(json_agg(json_build_object(
      'id',id,'category',category,'created_at',created_at,'image_url',image_url
    ) order by created_at desc),'[]'::json)
    from public.gallery_items""")
    if not isinstance(rows,list):
        raise RuntimeError("GALLERY_READ_RESULT_INVALID")
    results=[]
    counts={}
    for row in rows:
        status=check_url(row.get("image_url"))
        counts[status]=counts.get(status,0)+1
        path=urlparse(str(row.get("image_url") or "")).path
        results.append({
          "id":row.get("id"),
          "category":row.get("category"),
          "created_at":row.get("created_at"),
          "status":status,
          "host":urlparse(str(row.get("image_url") or "")).hostname or ""
        })
    print("GALLERY_TOTAL_RECORDS="+str(len(results)))
    print("GALLERY_IMAGE_URL_STATUS_COUNTS="+json.dumps(counts,sort_keys=True))
    for item in results:
        if item["status"]!="HTTP_200" and item["status"]!="HTTP_206":
            print("GALLERY_IMAGE_ISSUE="+json.dumps(item,separators=(",",":")))
    print("GALLERY_IMAGE_AUDIT=READ_ONLY_COMPLETE")
if __name__=="__main__":
    main()
