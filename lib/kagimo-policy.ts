import { AppError, type Role } from './model';
export type OrganizationClaim={id:string;name:string;role:'viewer'|'editor'|'approver'|'owner'};
export type WorkspaceGrant={id:string;role:'viewer'|'editor'|'approver'|'owner'};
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
