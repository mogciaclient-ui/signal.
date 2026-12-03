"""Provision staging-only credentials in memory, without printing their values."""
import base64,json,secrets,subprocess,urllib.request,urllib.error,urllib.parse,time
PROJECT='signal-9b304'; INSTANCE='signal-v2-staging'; DB='signal_v2_staging'
access=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
def request(method,url,data=None):
 body=None if data is None else json.dumps(data).encode()
 req=urllib.request.Request(url,data=body,method=method,headers={'Authorization':'Bearer '+access,'Content-Type':'application/json'})
 with urllib.request.urlopen(req) as response:return json.load(response)
def stored(name,make):
 root=f'https://secretmanager.googleapis.com/v1/projects/{PROJECT}/secrets/{name}'
 try:
  latest=request('GET',root+'/versions/latest:access')
  return base64.b64decode(latest['payload']['data']).decode()
 except urllib.error.HTTPError as e:
  if e.code!=404:raise
 try:request('POST',f'https://secretmanager.googleapis.com/v1/projects/{PROJECT}/secrets?secretId={name}',{'replication':{'automatic':{}},'labels':{'application':'signal-v2','environment':'staging'}})
 except urllib.error.HTTPError as e:
  if e.code!=409:raise
 value=make();request('POST',root+':addVersion',{'payload':{'data':base64.b64encode(value.encode()).decode()}});return value
admin=stored('signal-v2-staging-db-admin-password',lambda:secrets.token_urlsafe(36))
runtime=stored('signal-v2-staging-db-runtime-password',lambda:secrets.token_urlsafe(36))
connection=f'/cloudsql/{PROJECT}:asia-northeast1:{INSTANCE}'
for suffix,user,password in [('admin','signal_v2_bootstrap',admin),('runtime','signal_v2_app',runtime)]:
 stored(f'signal-v2-staging-database-{suffix}',lambda u=user,p=password:'postgresql://'+u+':'+urllib.parse.quote(p,safe='')+'@localhost/'+DB+'?host='+urllib.parse.quote(connection,safe=''))
print('Staging credentials stored in Secret Manager; no values emitted')
import sys
if '--credentials-only' in sys.argv:sys.exit(0)
def wait_operation(op):
 for attempt in range(30):
  state=request('GET',f'https://sqladmin.googleapis.com/sql/v1beta4/projects/{PROJECT}/operations/'+op['name'])
  if state.get('status')=='DONE':
   if state.get('error'):raise RuntimeError('Cloud SQL operation failed')
   return
  time.sleep(2)
 raise RuntimeError('Cloud SQL operation still running; rerun after completion')
sqlroot=f'https://sqladmin.googleapis.com/sql/v1beta4/projects/{PROJECT}/instances/{INSTANCE}'
try:op=request('POST',sqlroot+'/databases',{'name':DB,'charset':'UTF8'});print('Database creation operation:',op['name']);wait_operation(op)
except urllib.error.HTTPError as e:
 if e.code!=409:raise
users=request('GET',sqlroot+'/users')
if not any(u['name']=='signal_v2_bootstrap' for u in users.get('items',[])):
 op=request('POST',sqlroot+'/users',{'name':'signal_v2_bootstrap','password':admin,'type':'BUILT_IN'});print('Bootstrap user creation operation:',op['name']);wait_operation(op)
