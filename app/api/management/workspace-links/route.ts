import {Pool} from 'pg';
import {databaseOptions} from '../../../../lib/database-options';
import {workspaceManagementPrincipal} from '../../../../lib/kagimo-workspace-admin-auth';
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
  const actor=workspaceManagementPrincipal(req.headers.get('authorization'),body);let p;try{p=JSON.parse(body)}catch{throw new AppError(400,'入力を確認してください');}
  const uuid=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
  const fields=p?.action==='list'?['action','organizationId','search','after']:p?.action==='link'?['action','organizationId','operationId','reason','workspaceId']:p?.action==='create'?['action','organizationId','operationId','reason','name']:[];
  if(!p||typeof p!=='object'||Array.isArray(p)||!fields.length||Object.keys(p).some(k=>!fields.includes(k))||!uuid(p.organizationId))throw new AppError(400,'入力を確認してください');
  if(p.action==='list'){
   if(typeof p.search!=='string'||p.search.length>200||(p.after!==undefined&&!uuid(p.after)))throw new AppError(400,'検索条件を確認してください');
  }else if(!uuid(p.operationId)||typeof p.reason!=='string'||!p.reason.trim()||p.reason.length>500||(p.action==='link'?!uuid(p.workspaceId):typeof p.name!=='string'||p.name!==p.name.trim()||!p.name||p.name.length>200))throw new AppError(400,'接続内容を確認してください');
  if(!process.env.KAGIMO_IDENTITY_DATABASE_URL)throw new AppError(503,'管理APIのDB設定が未完了です');
  const pool=new Pool({...databaseOptions(process.env.KAGIMO_IDENTITY_DATABASE_URL,process.env.DATABASE_CA_CERT),max:1,idleTimeoutMillis:1000,connectionTimeoutMillis:5000});
  try{const client=await pool.connect();try{const result=(await client.query('SELECT signal_identity.manage_workspace_link($1,$2,$3) AS result',[actor,JSON.stringify(p),createHash('sha256').update(body).digest('hex')])).rows[0].result;if(Buffer.byteLength(JSON.stringify(result))>65536)throw new AppError(503,'確認結果が大きすぎます');return Response.json(result,{headers});}finally{client.release();}}finally{await pool.end();}
 }catch(error){const code=(error as {code?:string})?.code;const status=error instanceof AppError?error.status:code==='23505'?409:code==='42501'?403:['22023','22P02'].includes(code||'')?400:503;console.warn(JSON.stringify({event:'workspace_link_admin_request',status}));return Response.json({error:status===409?'会社または作業場所は既に接続されています':status===403?'Signalの本人IDと管理権限を確認してください':status===400?'接続内容を確認してください':'Signalの作業場所を確認できませんでした'},{status,headers});}
}
