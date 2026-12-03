"""Verify pooler TLS/login without exposing a connection URL."""
import json,os,pathlib,subprocess,base64,sys
root=pathlib.Path(__file__).resolve().parents[1]
role=sys.argv[1]
if role not in ['runtime','migration']:raise ValueError('Invalid role')
raw=subprocess.check_output(['gcloud','secrets','versions','access','latest','--secret=signal-v2-supabase-'+role,'--project=signal-9b304'],text=True).strip()
raw=raw.replace('/var/run/db-ca/supabase.crt','/tmp/signal-supabase-ca.crt')
env=dict(os.environ,DATABASE_URL=raw)
code="""import pg from 'pg'; const c=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:30000});
try {await c.connect(); const r=await c.query('SELECT current_user, current_database()');console.log(JSON.stringify({...r.rows[0],clientTls:c.connection.stream.encrypted===true,certificateAuthorized:c.connection.stream.authorized===true}));}
catch(e){console.log(JSON.stringify({connected:false,code:e.code||e.name}));process.exitCode=1;}finally{await c.end().catch(()=>{});}"""
raise SystemExit(subprocess.run(['node','--input-type=module','--eval',code],cwd=root,env=env).returncode)
