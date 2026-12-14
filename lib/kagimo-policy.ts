import { AppError, type Role } from './model';
export type OrganizationClaim={id:string;name:string;role:'viewer'|'editor'|'approver'|'owner'};
export type WorkspaceGrant={id:string;role:'viewer'|'editor'|'approver'|'owner';adminScope?:true};
const roles=['viewer','editor','approver','owner'] as const;
export function organizationsClaim(value:unknown):OrganizationClaim[]{
 if(!Array.isArray(value)||value.length===0||value.length>100)throw new AppError(403,'kagimo.で利用できる会社がありません。');
 const seen=new Set<string>();
 return value.map(item=>{
  if(!item||typeof item!=='object'||typeof item.id!=='string'||typeof item.name!=='string'||!roles.includes(item.role)||seen.has(item.id))throw new AppError(403,'kagimo.の会社・権限情報を確認できません。');
  seen.add(item.id);return {id:item.id,name:item.name,role:item.role};
 });
}
// Editor and approver are separate capabilities, not a single hierarchy.
export function intersectRole(local:Role,remote:Role):Role{
 if(local==='admin')return remote==='owner'?'admin':remote;
 if(local==='operator')return remote==='owner'||remote==='editor'?'operator':'viewer';
 if(local==='owner')return remote;if(remote==='owner')return local;
 return local===remote?local:'viewer';
}
export function sessionAlive(row:{created_at:Date|string;last_seen_at:Date|string;auth_at:Date|string;expires_at:Date|string;revoked_at?:Date|string|null},now=Date.now()){
 return !row.revoked_at&&new Date(row.expires_at).getTime()>now&&now-new Date(row.created_at).getTime()<12*3600_000&&now-new Date(row.last_seen_at).getTime()<2*3600_000&&now-new Date(row.auth_at).getTime()<12*3600_000;
}

export function requireSingleWorkspace(grants:WorkspaceGrant[]){
 if(grants.length!==1)throw new AppError(403,'kagimo.でログイン先の会社を1社選んでください。');
 return grants[0];
}
/** Only server-issued grants for a currently registered administrator can span companies. */
export function initialWorkspace(grants:WorkspaceGrant[]){
 if(grants[0]?.adminScope===true&&grants[0].role==='owner'&&new Set(grants.map(g=>g.id)).size===grants.length&&grants.every(g=>g.role==='owner'))return grants[0];
 return requireSingleWorkspace(grants);
}
export function scopedKagimoAccess<T extends {operator:boolean;admin?:boolean;canManageNotices:boolean;workspaces:{id:string;role:Role;name:string}[]}>(access:T,grants:WorkspaceGrant[]){
 if(access.admin===true&&grants[0]?.adminScope===true){initialWorkspace(grants);const workspaces=access.workspaces.filter(w=>grants.some(g=>g.id===w.id&&g.role==='owner'));if(!workspaces.some(w=>w.id===grants[0].id))throw new AppError(403,'MOGCIA管理者の会社を確認できません。');return {...access,workspaces};}
 const selected=requireSingleWorkspace(grants);
 const workspace=access.workspaces.find(w=>w.id===selected.id);
 if(!workspace)throw new AppError(403,'選択した会社の利用権限がありません。');
 return {...access,operator:false,admin:false,canManageNotices:false,workspaces:[{...workspace,role:intersectRole(workspace.role,selected.role)}]};
}
