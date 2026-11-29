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
        return "EMPTY", "", 0
    url=str(url).strip()
    parsed=urlparse(url)
    if parsed.scheme!="https" or not parsed.hostname:
        return "INVALID_URL", "", 0
    if parsed.hostname not in ("neiscircle.site","supabase.neiscircle.site") and not parsed.hostname.endswith(".supabase.co"):
        return "UNEXPECTED_HOST", parsed.hostname, 0
    headers={"User-Agent":"NEIS-Gallery-ReadOnly-Audit/1.0","Accept":"image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8"}
    try:
        request=urllib.request.Request(url,method="HEAD",headers=headers)
        with urllib.request.urlopen(request,timeout=12) as response:
            status=response.status
            mime=response.headers.get_content_type()
            size=int(response.headers.get("Content-Length") or 0)
            if status>=400:
                return "HTTP_"+str(status),mime,size
            if not mime.startswith("image/"):
                return "NON_IMAGE_"+mime,mime,size
            if size==0:
                # Some gateways omit Content-Length on HEAD. Confirm one bounded
                # byte-range GET without downloading the complete original.
                ranged=dict(headers)
                ranged["Range"]="bytes=0-63"
                with urllib.request.urlopen(urllib.request.Request(url,headers=ranged),timeout=12) as body:
                    sample=body.read(64)
                    body_mime=body.headers.get_content_type()
                    if not body_mime.startswith("image/") or not sample:
                        return "EMPTY_OR_NON_IMAGE_BODY_"+body_mime,body_mime,len(sample)
                    return "HTTP_IMAGE_OK",body_mime,len(sample)
            return "HTTP_IMAGE_OK",mime,size
    except urllib.error.HTTPError as error:
        return "HTTP_"+str(error.code),error.headers.get_content_type() if error.headers else "",0
    except Exception as error:
        return "NETWORK_"+type(error).__name__.upper(),"",0

def image_dimensions(url):
    try:
        headers={"User-Agent":"NEIS-Gallery-ReadOnly-Audit/1.0","Range":"bytes=0-65535","Accept":"image/jpeg,image/png"}
        with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=15) as response:
            data=response.read(65536)
        if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data)>=24:
            width=int.from_bytes(data[16:20],"big")
            height=int.from_bytes(data[20:24],"big")
            return width,height,"PNG_HEADER"
        if data.startswith(b"\xff\xd8"):
            index=2
            sof={0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf}
            while index+4<=len(data):
                while index<len(data) and data[index]!=0xff:index+=1
                while index<len(data) and data[index]==0xff:index+=1
                if index>=len(data):break
                marker=data[index];index+=1
                if marker in (0xd8,0xd9,0x01) or 0xd0<=marker<=0xd7:continue
                if index+2>len(data):break
                length=int.from_bytes(data[index:index+2],"big")
                if length<2:break
                if marker in sof and index+7<=len(data):
                    height=int.from_bytes(data[index+3:index+5],"big")
                    width=int.from_bytes(data[index+5:index+7],"big")
                    return width,height,"JPEG_SOF"
                index+=length
            return 0,0,"JPEG_DIMENSION_NOT_FOUND_IN_FIRST_64KB"
        return 0,0,"UNKNOWN_SIGNATURE"
    except Exception as error:
        return 0,0,"DIMENSION_"+type(error).__name__.upper()

def main():
    rows=query("""select coalesce(json_agg(json_build_object(
      'id',id,'category',category,'created_at',created_at,'image_url',image_url
    ) order by created_at desc),'[]'::json)
    from public.gallery_items""")
    if not isinstance(rows,list):
        raise RuntimeError("GALLERY_READ_RESULT_INVALID")
    results=[]
    counts={}
    mime_counts={}
    browser_safe={"image/jpeg","image/png","image/webp","image/gif","image/avif","image/svg+xml","image/bmp"}
    for row in rows:
        status,mime,size=check_url(row.get("image_url"))
        counts[status]=counts.get(status,0)+1
        mime_counts[mime or "UNKNOWN"]=mime_counts.get(mime or "UNKNOWN",0)+1
        results.append({
          "id":row.get("id"),
          "category":row.get("category"),
          "created_at":row.get("created_at"),
          "status":status,
          "mime":mime,
          "bytes":size,
          "url":row.get("image_url")
        })
    print("GALLERY_TOTAL_RECORDS="+str(len(results)))
    print("GALLERY_IMAGE_URL_STATUS_COUNTS="+json.dumps(counts,sort_keys=True))
    print("GALLERY_IMAGE_MIME_COUNTS="+json.dumps(mime_counts,sort_keys=True))
    sizes=[item["bytes"] for item in results if item["bytes"]>0]
    if sizes:
        print("GALLERY_IMAGE_SIZE_RANGE_BYTES="+str(min(sizes))+":"+str(max(sizes)))
    for item in results:
        if item["category"]=="art":
            print("GALLERY_ART_ITEM="+json.dumps({
              "id":item["id"],"created_at":item["created_at"],
              "status":item["status"],"mime":item["mime"],"bytes":item["bytes"]
            },separators=(",",":")))
        if str(item["id"]) in ("22","27"):
            width,height,signature=image_dimensions(item["url"])
            item["dimensions"]=[width,height]
            item["signature"]=signature
            print("GALLERY_TARGET_IMAGE="+json.dumps(item,separators=(",",":")))
        if item["status"]!="HTTP_IMAGE_OK":
            print("GALLERY_IMAGE_ISSUE="+json.dumps(item,separators=(",",":")))
        elif item["mime"] not in browser_safe:
            print("GALLERY_IMAGE_FORMAT_REVIEW="+json.dumps(item,separators=(",",":")))
        elif item["bytes"] and item["bytes"]<1024:
            print("GALLERY_IMAGE_TINY_FILE="+json.dumps(item,separators=(",",":")))
    print("GALLERY_IMAGE_AUDIT=READ_ONLY_COMPLETE")
if __name__=="__main__":
    main()
