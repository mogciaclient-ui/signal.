import {createHash} from 'node:crypto';
import {database} from './store';
const base='https://www.kagimo.app/api/v1';
const blocked={sns_accounts:0,instagram_accounts:0,facebook_accounts:0,tiktok_accounts:0};
let token:{key:string;expires:number;value:Promise<string>}|undefined;
type Services={env:NodeJS.ProcessEnv;fetch:typeof fetch;db:()=>Pick<ReturnType<typeof database>,'query'>};
async function json(r:Response){if(!r.ok)throw Error('quota unavailable');const reader=r.body?.getReader();if(!reader)throw Error();const chunks:Uint8Array[]=[];let size=0;try{while(true){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>16384){await reader.cancel();throw Error()}chunks.push(p.value)}}finally{reader.releaseLock()}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
export async function workspaceAccountLimits(workspaceId:string,svc:Services={env:process.env,fetch,db:database}):Promise<{limits:Record<string,number|null>;error?:string}|null>{
 if(svc.env.KAGIMO_SOCIAL_LIMITS_ENABLED!=='1')return null;
 try{
  const bindings=await svc.db().query("SELECT organization_id FROM signal_identity.workspace_bindings WHERE issuer='https://www.kagimo.app' AND workspace_id=$1 AND active",[workspaceId]);
  if(!bindings.rows.length)return null;if(bindings.rows.length!==1)throw Error();const organization=bindings.rows[0].organization_id;if(typeof organization!=="string"||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(organization))throw Error();
  const id=svc.env.KAGIMO_SOCIAL_LIMITS_CLIENT_ID,secret=svc.env.KAGIMO_SOCIAL_LIMITS_CLIENT_SECRET;if(id!=='signal-social-limits'||!secret)throw Error();
  const key=createHash('sha256').update(id+secret).digest('hex');
  if(!token||token.key!==key||token.expires<Date.now()){
   const value=(async()=>{const data=await json(await svc.fetch(base+'/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(id+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)}));if(typeof data.access_token!=='string'||data.token_type!=='Bearer')throw Error();return data.access_token as string})();
   token={key,expires:Date.now()+240000,value};void value.catch(()=>{if(token?.value===value)token=undefined});
  }
  const data=await json(await svc.fetch(base+`/organizations/${organization}/social-account-limits`,{headers:{Authorization:'Bearer '+await token.value},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)}));
  if(data.organizationId!==organization||typeof data.active!=='boolean'||!data.limits||Array.isArray(data.limits)||!Object.hasOwn(data.limits,'sns_accounts')||Object.entries(data.limits).some(([k,v])=>!Object.hasOwn(blocked,k)||v!==null&&(!Number.isSafeInteger(v)||Number(v)<0)))throw Error();
  const platformKeys=["instagram_accounts","facebook_accounts","tiktok_accounts"];if(platformKeys.some(k=>Object.hasOwn(data.limits,k))&&!platformKeys.every(k=>Object.hasOwn(data.limits,k)))throw Error();
  if(!data.active)return{limits:{...blocked}};
  return{limits:data.limits};
 }catch{return{limits:{...blocked},error:'接続枠を確認できません。時間をおいて接続一覧を更新してください'};}
}
