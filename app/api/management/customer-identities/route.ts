import {Pool} from 'pg';
import {databaseOptions} from '../../../../lib/database-options';
import {customerIdentityPrincipal} from '../../../../lib/kagimo-customer-admin-auth';
import {createHash} from 'node:crypto';
import {AppError} from '../../../../lib/model';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:Request){
 const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex'};
 try{
  if(Number(req.headers.get('content-length')||0)>8192)throw new AppError(413,'入力が大きすぎます');
  const reader=req.body?.getReader();let body='',size=0;const chunks:Uint8Array[]=[];
  if(reader)try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>8192){await reader.cancel();throw new AppError(413,'入力が大きすぎます');}chunks.push(r.value);}}finally{reader.releaseLock();}
  try{body=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks));}catch{throw new AppError(400,'入力を確認してください');}
  const actor=customerIdentityPrincipal(req.headers.get('authorization'),body);let p;try{p=JSON.parse(body)}catch{throw new AppError(400,'入力を確認してください');}
  if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['operationId','organizationId','subject','name','email','enabled','signalSubject','role'].includes(k))||![p.operationId,p.organizationId,p.subject].every(v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v))||!['viewer','editor','approver','owner'].includes(p.role)||typeof p.enabled!=='boolean'||typeof p.name!=='string'||!p.name.trim()||p.name.length>100||typeof p.email!=='string'||p.email.length>254||(p.signalSubject!==undefined&&(typeof p.signalSubject!=='string'||!/^kagimo_customer_[a-f0-9-]{36}$/.test(p.signalSubject))))throw new AppError(400,'入力を確認してください');
  if(!process.env.KAGIMO_IDENTITY_DATABASE_URL)throw new AppError(503,'管理APIのDB設定が未完了です');
  const pool=new Pool({...databaseOptions(process.env.KAGIMO_IDENTITY_DATABASE_URL,process.env.DATABASE_CA_CERT),max:1,idleTimeoutMillis:1000,connectionTimeoutMillis:5000});
  try{const client=await pool.connect();try{const result=(await client.query('SELECT signal_identity.manage_customer_login($1,$2,$3,$4,$5) AS result',[actor,p.organizationId,p.operationId,JSON.stringify({subject:p.subject,name:p.name,email:p.email,enabled:p.enabled,role:p.role,...(p.signalSubject?{signalSubject:p.signalSubject}:{})}),createHash('sha256').update(body).digest('hex')])).rows[0].result;return Response.json(result,{headers});}finally{client.release();}}finally{await pool.end();}
 }catch(error){const code=(error as {code?:string})?.code;const status=error instanceof AppError?error.status:code==='23505'?409:code==='42501'?403:['22023','22P02'].includes(code||'')?400:503;console.warn(JSON.stringify({event:'customer_identity_admin_request',status}));return Response.json({error:'Signalの本人IDと管理権限を確認してください'},{status,headers});}
}
