#!/usr/bin/env python3
"""Read-only IP/DNS and live Caddy/Envoy policy audit. No auth secrets printed."""
import json,re,socket,hashlib,subprocess,ipaddress,shlex
from pathlib import Path
host='supabase.neiscircle.site'
def safe_command(argv,timeout=12):
 try:
  return subprocess.run(argv,capture_output=True,text=True,timeout=timeout)
 except Exception:
  return None

def load_searchbot_networks():
 try:
  import urllib.request
  req=urllib.request.Request('https://openai.com/searchbot.json',
      headers={'User-Agent':'NEIS-OAI-SearchBot-Firewall-Audit/1.0'})
  with urllib.request.urlopen(req,timeout=10) as response:
   data=json.loads(response.read(300000).decode('utf8','replace'))
  nets=[]
  for item in data.get('prefixes',[]):
   value=item.get('ipv4Prefix') or item.get('ipv6Prefix')
   if value:
    try:nets.append(ipaddress.ip_network(value,strict=False))
    except ValueError:pass
  return nets
 except Exception:
  return []

def audit_host_firewall():
 print('=== READ ONLY HOST FIREWALL AUDIT ===')
 ufw=safe_command(['sudo','-n','ufw','status','verbose'])
 if ufw and ufw.returncode==0:
  body=ufw.stdout.lower()
  state='ACTIVE' if 'status: active' in body else 'INACTIVE' if 'status: inactive' in body else 'UNKNOWN'
  print('HOST_UFW_STATUS='+state)
  incoming='UNKNOWN'
  match=re.search(r'default:\s*([^,\n]+)\s*\(incoming\)',body)
  if match:incoming=match.group(1).strip().upper().replace(' ','_')
  print('HOST_UFW_DEFAULT_INCOMING='+incoming)
  rules=[line.strip() for line in ufw.stdout.splitlines()
         if re.search(r'\b(?:80|443)(?:\s|/|,|$)',line) and
         re.search(r'\b(?:ALLOW|DENY|REJECT|LIMIT)\b',line,re.I)]
  print('HOST_UFW_WEB_RULE_COUNT='+str(len(rules)))
  print('HOST_UFW_WEB_RULE_ACTIONS='+(','.join(sorted(set(
      (re.search(r'\b(ALLOW|DENY|REJECT|LIMIT)\b',line,re.I).group(1).upper())
      for line in rules if re.search(r'\b(ALLOW|DENY|REJECT|LIMIT)\b',line,re.I)))) or 'NONE'))
  anywhere_count=sum(1 for line in rules if 'anywhere' in line.lower())
  restricted_lines=[line for line in rules if 'anywhere' not in line.lower()]
  print('HOST_UFW_WEB_ALLOW_ANYWHERE_RULE_COUNT='+str(sum(1 for line in rules if
        re.search(r'\bALLOW\b',line,re.I) and 'anywhere' in line.lower())))
  print('HOST_UFW_WEB_RESTRICTED_RULE_COUNT='+str(len(restricted_lines)))
  restricted_nets=[]
  for line in restricted_lines:
   if not re.search(r'\bALLOW\b',line,re.I):continue
   tokens=line.split()
   try:
    action_index=next(i for i,t in enumerate(tokens) if t.upper()=='ALLOW')
    source=' '.join(tokens[action_index+2:]).replace('(v6)','').strip()
    restricted_nets.append(ipaddress.ip_network(source,strict=False))
   except Exception:pass
  if ranges:
   covered=sum(1 for network in ranges if any(
       rule.version==network.version and rule.supernet_of(network) or rule==network
       for rule in restricted_nets))
   print('HOST_UFW_OAI_PREFIXES_COVERED_BY_SOURCE_ALLOW='+str(covered)+'/'+str(len(ranges)))
   blocked=sum(1 for network in ranges if any(
       rule.version==network.version and rule.overlaps(network)
       for rule in restricted_nets))
   print('HOST_UFW_OAI_PREFIXES_MATCHING_RESTRICTED_ALLOW='+str(blocked)+'/'+str(len(ranges)))
  else:
   print('HOST_UFW_OAI_PREFIXES_COVERED_BY_SOURCE_ALLOW=UNVERIFIED')
  if rules and anywhere_count==len(rules):
   print('HOST_UFW_WEB_RULE_SCOPE=ANYWHERE')
  elif restricted_lines:
   print('HOST_UFW_WEB_RULE_SCOPE=HAS_SOURCE_RESTRICTIONS')
  else:
   print('HOST_UFW_WEB_RULE_SCOPE=NO_WEB_RULES')
 else:
  print('HOST_UFW_STATUS=UNAVAILABLE')

 ranges=load_searchbot_networks()
 print('OAI_SEARCHBOT_OFFICIAL_PREFIX_COUNT='+str(len(ranges)) if ranges else
       'OAI_SEARCHBOT_OFFICIAL_PREFIX_COUNT=UNAVAILABLE')

 ipt=safe_command(['sudo','-n','iptables-save'])
 if not ipt or ipt.returncode!=0:
  print('HOST_IPTABLES_SAVE=UNAVAILABLE')
  print('HOST_IPTABLES_WEB_FILTERS=UNVERIFIED')
  return

 policies={}
 web_rules=[]
 for line in ipt.stdout.splitlines():
  if line.startswith(':'):
   parts=line[1:].split()
   if len(parts)>=2:policies[parts[0]]=parts[1]
   continue
  if not line.startswith('-A '):continue
  try:tokens=shlex.split(line)
  except Exception:continue
  chain=tokens[1] if len(tokens)>1 else 'UNKNOWN'
  proto=''
  ports=set()
  sources=[]
  target=''
  invert_source=False
  for i,token in enumerate(tokens):
   if token in ('-p','--protocol') and i+1<len(tokens):proto=tokens[i+1].lower()
   if token in ('--dport','--destination-port') and i+1<len(tokens):
    ports.update(p.strip() for p in re.split(r'[:,]',tokens[i+1]) if p.strip())
   if token in ('--dports','--destination-ports') and i+1<len(tokens):
    ports.update(p.strip() for p in re.split(r'[:,]',tokens[i+1]) if p.strip())
   if token in ('-s','--source') and i+1<len(tokens):
    value=tokens[i+1]
    if value.startswith('!'):invert_source=True;value=value[1:]
    try:sources.append(ipaddress.ip_network(value,strict=False))
    except ValueError:pass
   if token in ('-j','--jump') and i+1<len(tokens):target=tokens[i+1].upper()
  if proto in ('tcp','tcp6') and (ports & {'80','443'}):
   web_rules.append((chain,target,sources,invert_source))
 defaults={name:policies.get(name,'ABSENT') for name in
           ('INPUT','FORWARD','DOCKER-USER','DOCKER','ufw-user-input','ufw-user-forward')}
 for name,value in defaults.items():print('IPTABLES_'+name.replace('-','_')+'_POLICY='+value)
 print('IPTABLES_WEB_PORT_RULE_COUNT='+str(len(web_rules)))
 print('IPTABLES_WEB_ACCEPT_RULE_COUNT='+str(sum(1 for _,target,_,_ in web_rules if target=='ACCEPT')))
 print('IPTABLES_WEB_DROP_REJECT_RULE_COUNT='+str(sum(1 for _,target,_,_ in web_rules if target in ('DROP','REJECT'))))
 print('IPTABLES_WEB_SOURCE_FILTER_RULE_COUNT='+str(sum(1 for _,_,src,_ in web_rules if src)))
 explicit_deny=[]
 for chain,target,sources,invert in web_rules:
  if target not in ('DROP','REJECT') or invert:continue
  if not sources:
   explicit_deny.append((chain,target,None))
  else:
   for source in sources:
    if any(source.version==network.version and source.overlaps(network) for network in ranges):
     explicit_deny.append((chain,target,source))
 print('OAI_SEARCHBOT_MATCHING_SOURCE_DENY_RULE_COUNT='+str(len(explicit_deny)) if ranges else
       'OAI_SEARCHBOT_MATCHING_SOURCE_DENY_RULE_COUNT=UNVERIFIED')
 print('IPTABLES_WEB_GLOBAL_DENY_RULE_COUNT='+str(sum(1 for _,target,src,_ in web_rules
       if target in ('DROP','REJECT') and not src)))
 print('HOST_FIREWALL_AUDIT=READ_ONLY_COMPLETE')

def digest_addresses():
 try:
  values=sorted(set((item[0],item[4][0]) for item in socket.getaddrinfo(host,443,type=socket.SOCK_STREAM)))
  data=';'.join(str(fam)+':'+ip for fam,ip in values)
  print('DNS_ADDRESS_HASH='+hashlib.sha256(data.encode()).hexdigest()[:16])
  print('DNS_A_RECORD_COUNT='+str(sum(fam==socket.AF_INET for fam,_ in values)))
  print('DNS_AAAA_RECORD_COUNT='+str(sum(fam==socket.AF_INET6 for fam,_ in values)))
 except Exception:print('DNS_RESOLUTION=FAILED')
digest_addresses()
audit_host_firewall()
def inspect(name):
 try:
  p=subprocess.run(['sudo','-n','/usr/bin/docker','inspect',name],capture_output=True,text=True,timeout=12)
  return json.loads(p.stdout)[0] if p.returncode==0 else {}
 except Exception:return {}
def run(*args):
 try:return subprocess.run(['sudo','-n','/usr/bin/docker',*args],capture_output=True,text=True,timeout=15)
 except Exception:return None
def classify(prefix,data):
 low=data.lower()
 print(prefix+'_BYTES='+str(len(data)))
 print(prefix+'_PUBLIC_API_DOMAIN='+str('supabase.neiscircle.site' in low))
 for flag,terms in {
  'BASIC_AUTH':('basic_auth','basicauth'),
  'FORWARD_AUTH':('forward_auth','ext_authz'),
  'IP_MATCHER':('remote_ip','client_ip','source_ip','remoteip'),
  'DENY_STATUS':('respond 401','respond "unauthorized"','status: 401','status_code: 401','direct_response'),
  'REVERSE_PROXY':('reverse_proxy','proxy_pass','upstreams'),
  'ENVIRONMENT_AUTH':('basicauth','authentication','bearer','api_key'),
  'RATE_LIMIT':('rate_limit','rate-limit','limit_req')
 }.items():print(prefix+'_'+flag+'='+str(any(t in low for t in terms)))
 lines=data.splitlines()
 safe=[]
 for i,line in enumerate(lines):
  t=line.strip().lower()
  if not t or t.startswith('#'):continue
  kinds=[]
  for label,words in [('PUBLIC_SITE',('supabase.neiscircle.site',)),('BASIC_AUTH',('basic_auth','basicauth')),('AUTH_GATE',('forward_auth','ext_authz')),('CLIENT_IP',('remote_ip','client_ip')),('PROXY',('reverse_proxy','proxy_pass')),('HANDLE',('handle','route')),('REJECT_401',('respond 401','status: 401','status_code: 401')),('MATCHER',('@private','@protected','@public','@blocked','@api'))]:
   if any(t2 in t for t2 in words):kinds.append(label)
  if kinds:safe.append(str(i+1)+':'+','.join(kinds))
 print(prefix+'_STRUCTURE='+';'.join(safe[:90]))
def emit_safe_caddy_structure(data):
 allowed={'handle','handle_path','route','reverse_proxy','basic_auth','basicauth','respond','root','file_server','host','path','@studio','@public','@api','@private','@auth','@protected','@blocked','encode','tls','redir','header','log','import'}
 hide=False
 for i,line in enumerate(data.splitlines(),1):
  clean=line.strip()
  if not clean or clean.startswith('#'):continue
  if hide:
   if clean=='}':
    hide=False
    print('CADDY_SAFE_LINE_'+str(i)+'=}')
   else:print('CADDY_SAFE_LINE_'+str(i)+'=CREDENTIAL_REDACTED')
   continue
  parts=clean.replace('{',' { ').replace('}',' } ').split()
  if not parts:continue
  first=parts[0].lower()
  if first in ('basic_auth','basicauth'):
   print('CADDY_SAFE_LINE_'+str(i)+'=BASIC_AUTH_OPEN')
   hide='{' in clean
  elif clean in ('{','}') or first.endswith('{') or first.startswith('https://') or first.startswith(':'):
   print('CADDY_SAFE_LINE_'+str(i)+'='+('OPEN_BRACE' if clean=='{' else 'CLOSE_BRACE' if clean=='}' else 'SITE_OR_BLOCK'))
  elif first in allowed or first.startswith('@'):
   if first in ('header','log','tls','import'):
    print('CADDY_SAFE_LINE_'+str(i)+'='+first.upper()+'_REDACTED')
   else:
    safe=[]
    for token in parts[:5]:
     low=token.lower()
     if token in ('{','}') or re.fullmatch(r'@[A-Za-z0-9_-]{1,40}',token) or token.lower() in allowed or token in ('*','/','/*'):
      safe.append(token)
     elif token.startswith('/') and len(token)<80 and re.fullmatch(r'/[A-Za-z0-9_/*.-]*',token):safe.append(token)
     elif token in ('supabase-envoy:8000','supabase-envoy:10000','supabase-auth:9999','supabase-studio:3000'):
      safe.append(token)
     elif token in ('401','403','404'):safe.append(token)
     else:safe.append('VALUE_REDACTED')
    print('CADDY_SAFE_LINE_'+str(i)+'='+' '.join(safe))
  else:print('CADDY_SAFE_LINE_'+str(i)+'=OTHER_DIRECTIVE')

def audit_caddy_active():
 p=run('exec','supabase-caddy','sh','-c','wget -q -O - http://127.0.0.1:2019/config/ 2>/dev/null')
 if not p or p.returncode!=0:
  print('CADDY_ADMIN_CONFIG=UNAVAILABLE')
  return
 try:config=json.loads(p.stdout)
 except Exception:
  print('CADDY_ADMIN_CONFIG=NON_JSON')
  return
 print('CADDY_ADMIN_CONFIG=AVAILABLE')
 servers=(((config.get('apps') or {}).get('http') or {}).get('servers') or {})
 print('ACTIVE_CADDY_HTTP_SERVER_COUNT='+str(len(servers)))
 def flatten_handlers(node):
  out=[]
  if isinstance(node,dict):
   if isinstance(node.get('handler'),str):out.append(node['handler'])
   for v in node.values():out+=flatten_handlers(v)
  elif isinstance(node,list):
   for v in node:out+=flatten_handlers(v)
  return out
 for server_name,server in servers.items():
  for i,route in enumerate(server.get('routes') or []):
   paths=[]
   def walk_match(x):
    if isinstance(x,dict):
     for k,v in x.items():
      if k=='path' and isinstance(v,list):paths.extend(str(p) for p in v if isinstance(p,str))
      else:walk_match(v)
    elif isinstance(x,list):
     for value in x:walk_match(value)
   walk_match(route.get('match') or [])
   handlers=flatten_handlers(route.get('handle') or [])
   label='PUBLIC_AUTH_MATCH' if any('/auth/v1' in p for p in paths) else 'OTHER'
   print('ACTIVE_CADDY_ROUTE_'+str(i)+'_TYPE='+label)
   print('ACTIVE_CADDY_ROUTE_'+str(i)+'_BASIC_AUTH='+str('authentication' in handlers))
   print('ACTIVE_CADDY_ROUTE_'+str(i)+'_PROXY='+str('reverse_proxy' in handlers))
   print('ACTIVE_CADDY_ROUTE_'+str(i)+'_API_PATH='+str(any('/auth/v1' in p for p in paths)))
 print('ACTIVE_CADDY_BASIC_AUTH_HANDLER_COUNT='+str(flatten_handlers(config).count('authentication')))
 # Caddyfile is adapted into nested subroutes: inspect matcher paths at every depth.
 seen=0
 def visit(x,level=0):
  nonlocal seen
  if seen>=65:return
  if isinstance(x,dict):
   if 'match' in x and 'handle' in x and isinstance(x.get('match'),list):
    matches=x.get('match') or []
    found_paths=[]
    for group in matches:
     if isinstance(group,dict) and isinstance(group.get('path'),list):
      found_paths.extend(str(v) for v in group['path'] if isinstance(v,str))
    hs=[v.get('handler') for v in x.get('handle',[]) if isinstance(v,dict)]
    important=any('/auth/v1' in p for p in found_paths)
    if important or 'authentication' in hs or 'reverse_proxy' in hs:
     seen+=1
     print('ACTIVE_CADDY_NESTED_'+str(seen)+'_LEVEL='+str(level))
     print('ACTIVE_CADDY_NESTED_'+str(seen)+'_PUBLIC_AUTH_PATH='+str(important))
     print('ACTIVE_CADDY_NESTED_'+str(seen)+'_BASIC_AUTH='+str('authentication' in hs))
     print('ACTIVE_CADDY_NESTED_'+str(seen)+'_REVERSE_PROXY='+str('reverse_proxy' in hs))
   for val in x.values():visit(val,level+1)
  elif isinstance(x,list):
   for val in x:visit(val,level+1)
 visit(config)


for name in ('supabase-caddy','supabase-envoy'):
 meta=inspect(name)
 print(name.replace('-','_').upper()+'_RUNNING='+str(meta.get('State',{}).get('Running',False)))
 if name=='supabase-caddy':
  files=['/etc/caddy/Caddyfile','/config/Caddyfile','/srv/Caddyfile']
  cmd=meta.get('Config',{}).get('Cmd',[])
  if isinstance(cmd,list):
   for i,x in enumerate(cmd):
    if x in ('--config','-config') and i+1<len(cmd):files.append(cmd[i+1])
  for f in dict.fromkeys(files):
   if not f.startswith('/'):continue
   p=run('exec',name,'cat',f)
   if p and p.returncode==0 and len(p.stdout)<250000:
    classify('CADDY_LIVE',p.stdout)
    emit_safe_caddy_structure(p.stdout)
    break
  else:print('CADDY_LIVE_CONFIG=UNAVAILABLE')
  print('CADDY_CONFIG_MOUNT_COUNT='+str(len(meta.get('Mounts') or [])))
 if name=='supabase-envoy':
  p=run('exec',name,'cat','/etc/envoy/envoy.yaml')
  if p and p.returncode==0 and len(p.stdout)<250000:classify('ENVOY_LIVE',p.stdout)
audit_caddy_active()
def check_local_public_paths():
 import urllib.request,urllib.error
 for name,path in [('OAUTH_TEST','/oauth-test/'),('AUTH_SETTINGS','/auth/v1/settings'),('RANDOM','/neis-health-test-nonexistent')]:
  req=urllib.request.Request('https://supabase.neiscircle.site'+path,headers={'User-Agent':'NEIS-Local-Route-Audit','Origin':'https://neiscircle.site'})
  try:r=urllib.request.urlopen(req,timeout=10)
  except urllib.error.HTTPError as e:r=e
  except Exception:
   print('LOCAL_'+name+'_NETWORK=FAILED');continue
  with r:
   text=r.read(256).decode('utf8','replace').strip().lower()
   typ='UNAUTHORIZED' if text in ('unauthorized','401 unauthorized','unauthorised') else 'ACCESS_DENIED' if 'access denied' in text else 'HTML' if text.startswith('<') else 'OTHER'
   print('LOCAL_'+name+'_HTTP='+str(r.status))
   print('LOCAL_'+name+'_BODY_CLASS='+typ)
   print('LOCAL_'+name+'_WWW_AUTH_BASIC='+str(r.headers.get('WWW-Authenticate','').lower().startswith('basic')))
check_local_public_paths()
print('AUDIT=SAFE_READ_ONLY')
