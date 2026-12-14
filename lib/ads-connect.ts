import {createHash,randomBytes,timingSafeEqual} from "node:crypto";
import {AppError,assertRole,type Actor} from "./model";
import type {WorkspaceGrant} from "./kagimo-policy";
import {connectServices} from "./social-connect";
const hash=(id:string,nonce:string)=>createHash("sha256").update(`signal-ads:${id}:${nonce}`).digest("hex");
export async function startAdsConnect(actor:Actor,accountId:unknown,origin:string,svc=connectServices,management=false){
 if(typeof accountId!=="string")throw new AppError(400,"Instagramを選択してください");
 await svc.store(actor,false,s=>{assertRole(actor,["owner","operator","editor","approver"]);if(!s.accounts.some(a=>a.id===accountId&&!a.replacedBy&&["instagram","facebook"].includes(a.platform||"instagram")&&a.status==="connected"))throw new AppError(404,"接続中のInstagramを選択してください");});
 if(svc.sample())throw new AppError(400,"サンプル環境では接続できません");
 const profileId=await svc.profile(actor,true);if(!profileId)throw new AppError(503,"接続先を準備できませんでした");
 const nonce=randomBytes(32).toString("base64url"),callback=new URL("/api/ads/callback",origin);callback.search=new URLSearchParams({signal_nonce:nonce,signal_account:accountId}).toString();
 const query=new URLSearchParams({profileId,loginMode:"classic",scopes:management?"ads":"ads_read",redirect_url:callback.href,welcome:"true",brandName:"Signal."});
 const result=await svc.request<{authUrl?:string;alreadyConnected?:boolean;accountId?:string}>(`connect/facebook/ads?${query}`);
 if(result.alreadyConnected===true){
  const data=await svc.request<{accounts:{_id:string;platform:string;profileId:string|{_id:string};isActive?:boolean}[]}>(`accounts?${new URLSearchParams({profileId})}`);
  const verified=data.accounts?.filter(a=>a._id===result.accountId&&a.platform==='metaads'&&a.isActive!==false&&(typeof a.profileId==='string'?a.profileId:a.profileId?._id)===profileId);
  if(verified?.length!==1)throw new AppError(403,'既存の広告接続の所属を確認できません');
  await svc.store(actor,true,s=>{assertRole(actor,['owner','operator','editor','approver']);const target=s.accounts.find(a=>a.id===accountId&&!a.replacedBy&&['instagram','facebook'].includes(a.platform||'instagram')&&a.status==='connected');if(!target)throw new AppError(409,'接続先が変更されました');target.adsConnection={accountId:verified[0]._id,profileId,connectedAt:new Date().toISOString()};});
  const targetPlatform=await svc.store(actor,false,s=>s.accounts.find(a=>a.id===accountId)?.platform||'instagram');
  const destination=new URL(`/${targetPlatform}/ads`,origin);destination.search=new URLSearchParams({account:accountId,adsConnection:'connected'}).toString();return {authUrl:destination.href,nonce:''};
 }
 let target:URL;try{target=new URL(result.authUrl||"")}catch{throw new AppError(502,"広告の認証URLを確認できませんでした")}
 if(target.protocol!=="https:"||target.username||target.password||!["facebook.com","zernio.com"].some(d=>target.hostname===d||target.hostname.endsWith("."+d)))throw new AppError(502,"広告の認証URLを確認できませんでした");
 await svc.put(hash(accountId,nonce),actor);return {authUrl:target.href,nonce};
}
export async function finishAdsConnect(subject:string,url:URL,cookie:string|undefined,svc=connectServices,grants?:WorkspaceGrant[]){
 const nonce=url.searchParams.get("signal_nonce")||"",id=url.searchParams.get("signal_account")||"";
 if(!/^[\w-]{43}$/.test(nonce)||!cookie||cookie.length!==nonce.length||!timingSafeEqual(Buffer.from(cookie),Buffer.from(nonce)))throw new AppError(400,"接続元を確認できません。やり直してください");
 const workspaceId=await svc.take(hash(id,nonce),subject);if(!workspaceId)throw new AppError(400,"接続の有効期限が切れました");
 const grant=grants?.find(g=>g.id===workspaceId);if(grants&&!grant)throw new AppError(403,"このワークスペースへの接続は許可されていません");
 const actor:Actor={subject,workspaceId,role:"viewer",...(grant?{roleCap:grant.role}:{})};const platform=await svc.store(actor,false,s=>{assertRole(actor,["owner","operator","editor","approver"]);if(!s.accounts.some(a=>a.id===id&&!a.replacedBy&&["instagram","facebook"].includes(a.platform||"instagram")&&a.status==="connected"))throw new AppError(404,"接続するアカウントを確認してください");return s.accounts.find(a=>a.id===id)!.platform||"instagram";});
 if(url.searchParams.has("error"))return {workspaceId,accountId:id,platform,status:"cancelled"};
 const profileId=await svc.profile(actor);if(!profileId||url.searchParams.get("profileId")!==profileId||url.searchParams.get("connected")!=="metaads")throw new AppError(403,"広告接続の所属を確認できません");
 const accountId=url.searchParams.get("accountId"),data=await svc.request<{accounts:{_id:string;platform:string;profileId:string|{_id:string};isActive?:boolean}[]}>(`accounts?${new URLSearchParams({profileId})}`);
 const verified=data.accounts?.filter(a=>a._id===accountId&&a.platform==="metaads"&&a.isActive!==false&&(typeof a.profileId==="string"?a.profileId:a.profileId?._id)===profileId);
 if(verified?.length!==1)throw new AppError(403,"接続した広告アカウントを確認できません");
 if(url.searchParams.has("missing_permissions"))return {workspaceId,accountId:id,platform,status:"limited"};
 await svc.store(actor,true,s=>{assertRole(actor,["owner","operator","editor","approver"]);const target=s.accounts.find(a=>a.id===id&&!a.replacedBy&&["instagram","facebook"].includes(a.platform||"instagram")&&a.status==="connected");if(!target)throw new AppError(409,"接続先が変更されました");target.adsConnection={accountId:verified[0]._id,profileId,connectedAt:new Date().toISOString()};});
 return {workspaceId,accountId:id,platform,status:"connected"};
}

export const startAdsManageConnect=(actor:Actor,accountId:unknown,origin:string)=>startAdsConnect(actor,accountId,origin,connectServices,true);
