/** Private portable snapshot; never writes plaintext data or credentials to disk. */
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

const root=new URL('../',import.meta.url);
const env=JSON.parse(await readFile(new URL('.local/staging.env.yaml',root),'utf8'));
const config=JSON.parse(await readFile(new URL('.local/staging-config.json',root),'utf8'));
const project='signal-9b304', bucket=env.MEDIA_BUCKET, keyName=env.TOKEN_KMS_KEY;
if(bucket!=='signal-9b304-v2-staging-media'||!keyName.startsWith(`projects/${project}/`))throw Error('Unexpected backup destination');
const tables=['workspaces','memberships','social_accounts','posts','post_events','metric_snapshots','sync_runs','media_uploads','oauth_states','oauth_pending'];
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const digest=rows=>createHash('sha256').update(JSON.stringify(rows.map(r=>JSON.stringify(canonical(r))).sort())).digest('hex');
let stage='credentials', c, restore;
const verification={createdAt:new Date().toISOString(),project,bucket,workspace:config.workspaceId};
try {
  const token=execFileSync('gcloud',['auth','print-access-token'],{encoding:'utf8'}).trim();
  async function api(url,options={}) {
    const r=await fetch(url,{...options,headers:{Authorization:`Bearer ${token}`,...options.headers},signal:AbortSignal.timeout(60_000)});
    if(!r.ok)throw Object.assign(Error('Cloud API request failed'),{code:`HTTP_${r.status}`});
    return r;
  }
  const caPath=new URL('.local/supabase-public-ca.crt',root);
  const cert=await fetch('https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt',{signal:AbortSignal.timeout(30_000)});
  if(!cert.ok)throw Error('CA download failed');
  await writeFile(caPath,await cert.text());
  const secret=execFileSync('gcloud',['secrets','versions','access','2','--secret=signal-v2-supabase-runtime',`--project=${project}`],{encoding:'utf8'}).trim();
  const url=new URL(secret);url.searchParams.set('sslrootcert',caPath.pathname);
  c=new pg.Client({connectionString:url.toString(),connectionTimeoutMillis:30_000});
  stage='snapshot';await c.connect();
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await c.query("SET LOCAL TIME ZONE 'UTC'");
  await c.query("SELECT set_config('signal.workspace_id',$1,true)",[config.workspaceId]);
  const data={};
  for(const table of tables) {
    const column=table==='workspaces'?'id':'workspace_id';
    data[table]=(await c.query(`SELECT to_jsonb(t) AS row FROM public.${table} t WHERE ${column}=$1`,[config.workspaceId])).rows.map(r=>r.row);
  }
  if(data.workspaces.length!==1||data.memberships.length===0||data.social_accounts.length===0)throw Error('Incomplete snapshot');
  await c.query('COMMIT');await c.end();c=undefined;
  let schema=await readFile(new URL('db/001_core.sql',root),'utf8');
  // Back up the deployed schema while an additive Strategy migration is pending.
  // jsonb_populate_record would otherwise insert NULL into a not-yet-live column.
  if(!Object.hasOwn(data.workspaces[0],'strategies'))
    schema=schema.replace(/^ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS strategies[^\n]*\n/m,'');
  const privateApi=await readFile(new URL('db/002_private_api.sql',root),'utf8');
  const hardeningModule=await readFile(new URL('scripts/supabase-hardening.mjs',root),'utf8');
  const hardening=hardeningModule.match(/await c\.query\(`([\s\S]*?)`\);/)[1];
  const snapshot={format:'signal-portable-backup-v1',createdAt:verification.createdAt,workspace:config.workspaceId,schema,privateApi,hardening,tables:data};
  const bytes=Buffer.from(JSON.stringify(snapshot));
  const key=randomBytes(32),iv=randomBytes(12),aad=Buffer.from('Signal portable backup v1');
  const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad);
  const ciphertext=Buffer.concat([cipher.update(gzipSync(bytes)),cipher.final()]);
  stage='wrap-key';
  const wrap=await (await api(`https://cloudkms.googleapis.com/v1/${keyName}:encrypt`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plaintext:key.toString('base64')})})).json();
  const envelope={format:'signal-encrypted-backup-v1',keyName,wrappedKey:wrap.ciphertext,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')};
  const name=`backups/retire-cloudsql-${verification.createdAt.replace(/[:.]/g,'-')}.json.enc`;
  const encrypted=Buffer.from(JSON.stringify(envelope));
  stage='upload';
  const uploaded=await (await api(`https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=media&ifGenerationMatch=0&name=${encodeURIComponent(name)}`,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:encrypted})).json();
  verification.object=`gs://${bucket}/${name}`;verification.generation=uploaded.generation;verification.encryptedBytes=encrypted.length;
  stage='download-and-decrypt';
  const downloaded=Buffer.from(await (await api(`https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(name)}?alt=media&generation=${uploaded.generation}`)).arrayBuffer());
  if(!encrypted.equals(downloaded))throw Error('Stored object mismatch');
  const stored=JSON.parse(downloaded.toString());
  const unwrapped=await (await api(`https://cloudkms.googleapis.com/v1/${keyName}:decrypt`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ciphertext:stored.wrappedKey})})).json();
  const decipher=createDecipheriv('aes-256-gcm',Buffer.from(unwrapped.plaintext,'base64'),Buffer.from(stored.iv,'base64'));
  decipher.setAAD(aad);decipher.setAuthTag(Buffer.from(stored.tag,'base64'));
  const restored=JSON.parse(gunzipSync(Buffer.concat([decipher.update(Buffer.from(stored.ciphertext,'base64')),decipher.final()])).toString());
  stage='restore-in-memory-postgres';restore=new PGlite();
  await restore.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE ROLE signal_v2_app NOBYPASSRLS; CREATE ROLE signal_v2_migrate NOBYPASSRLS;');
  await restore.exec(restored.schema);await restore.exec(restored.privateApi);await restore.exec(restored.hardening);
  await restore.exec("BEGIN; SET LOCAL TIME ZONE 'UTC';");
  verification.tables=[];
  for(const table of tables) {
    for(const row of restored.tables[table])await restore.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_record(NULL::${table},$1::jsonb)`,[JSON.stringify(row)]);
    const rows=(await restore.query(`SELECT to_jsonb(t) AS row FROM ${table} t`)).rows.map(r=>r.row);
    const hash=digest(rows);
    if(hash!==digest(data[table]))throw Error('Restored row mismatch');
    verification.tables.push({table,rows:rows.length,sha256:hash,verified:true});
  }
  await restore.exec('COMMIT; SET ROLE signal_v2_app;');
  await restore.query("SELECT set_config('signal.workspace_id',$1,false)",['00000000-0000-4000-8000-000000000000']);
  if((await restore.query('SELECT * FROM social_accounts')).rows.length!==0)throw Error('Restored RLS mismatch');
  await restore.query("SELECT set_config('signal.workspace_id',$1,false)",[config.workspaceId]);
  if((await restore.query('SELECT * FROM social_accounts')).rows.length!==data.social_accounts.length)throw Error('Restored app access failed');
  await restore.exec('RESET ROLE; SET ROLE anon;');
  let denied=false;try{await restore.query('SELECT * FROM social_accounts');}catch{denied=true;}
  if(!denied)throw Error('Restored public access was permitted');
  verification.restoreVerified=true;verification.restoredRlsVerified=true;verification.metaTokensRemainEncrypted=true;
  verification.snapshotSha256=createHash('sha256').update(bytes).digest('hex');
  verification.note='Downloaded encrypted cloud object, unwrapped with KMS, restored all ten tables into isolated in-memory PGlite; full row hashes matched. No active DB changed.';
  await writeFile(new URL('.local/cloudsql-retirement-backup.json',root),JSON.stringify(verification,null,2));
  await api(`https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(name+'.verification.json')}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(verification)});
  console.log(JSON.stringify(verification));
} catch(error) {
  console.error(JSON.stringify({backupVerified:false,stage,code:error.code||error.name}));process.exitCode=1;
} finally {
  await c?.end().catch(()=>{});await restore?.close();
}
