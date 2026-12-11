import {withState,database} from './store';
import {demo,AppError} from './model';
import {parseTrackingCapability,verifiedTracking,type SiteTracking} from './site-tracking';
import {requireContract,workspaceContract} from './kagimo-contract';
import {timingSafeEqual} from 'node:crypto';
// Public tag traffic reads only its own configuration, never posts or metrics.
export async function withTracking<T>(cap:unknown,mutate:boolean,operation:(config:SiteTracking)=>T){
 const {workspaceId,accountId,key}=parseTrackingCapability(cap);
 if(demo())return withState({subject:'site-tracking-test',workspaceId,role:'viewer',system:true},mutate,s=>operation(verifiedTracking(s,accountId,key)));
 requireContract(await workspaceContract(workspaceId));
 const client=await database().connect();
 try{
  await client.query(mutate?'BEGIN':'BEGIN READ ONLY');
  await client.query("SELECT set_config('signal.workspace_id',$1,true)",[workspaceId]);
  const r=await client.query(`SELECT payload->'siteTracking' AS config FROM social_accounts WHERE workspace_id=$1 AND id=$2 AND COALESCE(payload->>'replacedBy','')=''${mutate?' FOR UPDATE':''}`,[workspaceId,accountId]);
  const c=r.rows[0]?.config as SiteTracking|undefined;
  if(!c||typeof c.key!=='string'||c.key.length!==key.length||!timingSafeEqual(Buffer.from(c.key),Buffer.from(key)))throw new AppError(404,'計測設定が見つかりません');
  const before=JSON.stringify(c),result=operation(c);
  if(mutate&&before!==JSON.stringify(c))await client.query("UPDATE social_accounts SET payload=jsonb_set(payload,'{siteTracking}',$3::jsonb) WHERE workspace_id=$1 AND id=$2",[workspaceId,accountId,JSON.stringify(c)]);
  await client.query('COMMIT');return result;
 }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}
