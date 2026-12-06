import {Pool} from 'pg';
import {databaseOptions} from '../../../../lib/database-options';
import {identityAdminPrincipal} from '../../../../lib/kagimo-identity-admin-auth';
import {adminAuth} from '../../../../lib/auth';
import {AppError} from '../../../../lib/model';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request){
 const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
 try{
  if(Number(req.headers.get('content-length')||0)>8192)throw new AppError(413,'入力が大きすぎます');
  const reader=req.body?.getReader();let body='',size=0;const chunks:Uint8Array[]=[];
  if(reader)try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>8192){await reader.cancel();throw new AppError(413,'入力が大きすぎます');}chunks.push(r.value);}}finally{reader.releaseLock();}
  body=Buffer.concat(chunks).toString('utf8');
  const actor=identityAdminPrincipal(req.headers.get('authorization'),body),p=JSON.parse(body);
  if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['operationId','organizationId','subject','name','email','enabled','signalSubject'].includes(k))||![p.operationId,p.organizationId,p.subject].every(v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v))||typeof p.enabled!=='boolean'||typeof p.name!=='string'||!p.name.trim()||p.name.length>100||typeof p.email!=='string'||p.email.length>254)throw new AppError(400,'入力を確認してください');
  if(p.signalSubject&&p.signalSubject!==`kagimo_${p.subject}`){try{const user=await adminAuth().getUser(p.signalSubject);if(user.disabled)throw new AppError(403,'停止中のSignal IDです');}catch(error){if((error as {code?:string}).code==='auth/user-not-found')throw new AppError(400,'このFirebase UIDは存在しません');throw error;}}
  if(!process.env.KAGIMO_IDENTITY_DATABASE_URL)throw new AppError(503,'管理APIのDB設定が未完了です');
  const pool=new Pool({...databaseOptions(process.env.KAGIMO_IDENTITY_DATABASE_URL,process.env.DATABASE_CA_CERT),max:1,idleTimeoutMillis:1000,connectionTimeoutMillis:5000});
  try{const client=await pool.connect();try{const result=(await client.query('SELECT signal_identity.manage_login($1,$2,$3,$4) AS result',[actor,p.organizationId,p.operationId,JSON.stringify({subject:p.subject,name:p.name,email:p.email,enabled:p.enabled,...(p.signalSubject?{signalSubject:p.signalSubject}:{})})])).rows[0].result;return Response.json(result,{headers});}finally{client.release();}}finally{await pool.end();}
 }catch(error){const code=(error as {code?:string})?.code;const status=error instanceof AppError?error.status:code==='23505'?409:code==='42501'?403:code==='22023'?400:503;console.warn(JSON.stringify({event:'identity_admin_request',status}));return Response.json({error:'Signalの本人IDと管理権限を確認してください'},{status,headers});}
}
