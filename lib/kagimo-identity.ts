import type {Pool,PoolClient} from 'pg';
import {database} from './store';
import {AppError} from './model';
import {organizationsClaim,type WorkspaceGrant} from './kagimo-policy';
type Database=Pick<Pool,'query'|'connect'>;
export async function administratorGrants(client:PoolClient,subject:string,primary:WorkspaceGrant):Promise<WorkspaceGrant[]|null>{
 if(primary.role!=='owner'||!process.env.KAGIMO_ADMIN_WORKSPACE_ID||primary.id!==process.env.KAGIMO_ADMIN_WORKSPACE_ID)return null;
 await client.query("SELECT set_config('signal.auth_subject',$1,true)",[subject]);
 const permitted=await client.query(`SELECT 1 FROM signal_operator.operators o WHERE o.auth_subject=$1 AND o.active AND o.is_admin`,[subject]);
 if(!permitted.rowCount)return null;
 const all=await client.query('SELECT id FROM public.workspaces ORDER BY name,id');
 return [{...primary,adminScope:true},...all.rows.filter(w=>w.id!==primary.id).map(w=>({id:w.id,role:'owner' as const}))];
}
export async function currentGrants(client:PoolClient,issuer:string,subject:string,value:unknown){
 const claims=organizationsClaim(value);
 if(claims.length!==1)throw new AppError(403,'kagimo.でログイン先の会社を1社選んでください。');
 await client.query("SELECT set_config('signal.auth_subject',$1,true)",[subject]);
 const {rows}=await client.query(`SELECT b.organization_id,b.workspace_id FROM signal_identity.workspace_bindings b
 WHERE b.issuer=$1 AND b.organization_id=ANY($3::text[]) AND b.active AND (
 EXISTS(SELECT 1 FROM signal_operator.operators o WHERE o.auth_subject=$2 AND o.active AND o.is_admin)
 OR EXISTS(SELECT 1 FROM public.memberships m WHERE m.workspace_id=b.workspace_id AND m.auth_subject=$2)
 OR EXISTS(SELECT 1 FROM signal_operator.operator_assignments a JOIN signal_operator.operators o ON o.auth_subject=a.auth_subject AND o.active WHERE a.workspace_id=b.workspace_id AND a.auth_subject=$2 AND a.active))`,[issuer,subject,claims.map(c=>c.id)]);
 if(!rows.length)throw new AppError(403,'kagimo.とSignalの両方で許可されたワークスペースがありません');
 const grants=rows.map(row=>({id:row.workspace_id,role:claims.find(c=>c.id===row.organization_id)!.role})) as WorkspaceGrant[];
 return await administratorGrants(client,subject,grants[0])||grants;
}
export async function mappedIdentity(issuer:string,subject:string,email:string,organizations:unknown,db:Database=database()){
 const client=await db.connect();
 try{
  await client.query('BEGIN');
  const link=(await client.query('SELECT auth_subject,email FROM signal_identity.links WHERE issuer=$1 AND subject=$2 AND revoked_at IS NULL AND login_enabled',[issuer,subject])).rows[0];
  if(!link||link.email.toLowerCase()!==email.toLowerCase())throw new AppError(403,'管理者による本人IDの対応付けを確認してください');
  const workspaces=await currentGrants(client,issuer,link.auth_subject,organizations);
  await client.query('COMMIT');return {subject:link.auth_subject,workspaces};
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
