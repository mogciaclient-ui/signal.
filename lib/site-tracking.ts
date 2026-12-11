import {randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {AppError,assertRole,type Actor,type State} from './model';
import {requireRecentAuthentication} from './recent-auth';
export type SiteGoal='inquiry'|'application';
export type SiteRule={mode:'page'|'manual';path:string};
export type SiteTracking={revision:number;key:string;origin:string;pixelId:string;pixelMode:'install'|'existing';enabled:boolean;inquiry:SiteRule;application:SiteRule;updatedAt:string;test?:{hash:string;expiresAt:string;receipts:{kind:string;source:'website'|'preview';at:string}[]}};
export const blankSiteTracking=()=>({revision:0,origin:'',pixelId:'',pixelMode:'install' as const,enabled:true,inquiry:{mode:'page' as const,path:''},application:{mode:'page' as const,path:''}});
export const testHash=(v:string)=>createHash('sha256').update(v).digest('hex');
const equal=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function siteOrigin(value:unknown,local=false){
 let u:URL;try{u=new URL(String(value))}catch{throw new AppError(400,'サイトのURLを入力してください')}
 const loop=['127.0.0.1','localhost'].includes(u.hostname);
 if(u.username||u.password||u.search||u.hash||u.protocol!=='https:'&&!(local&&loop&&u.protocol==='http:')||!loop&&(!u.hostname.includes('.')||u.hostname.endsWith('.'))||u.port&&u.port!=='443'&&!(local&&loop))throw new AppError(400,'HTTPSのサイトURLを入力してください');
 return u.origin;
}
function rule(input:unknown,origin:string):SiteRule{
 const v=input as Record<string,unknown>;
 if(!v||!['page','manual'].includes(String(v.mode)))throw new AppError(400,'完了条件を選択してください');
 if(v.mode==='manual')return {mode:'manual',path:''};
 if(typeof v.path!=='string'||v.path.length>500||!v.path.trim())throw new AppError(400,'完了ページのURLまたはパスを入力してください');
 let u:URL;try{u=new URL(v.path,origin)}catch{throw new AppError(400,'完了ページを確認してください')}
 if(u.origin!==origin||u.search||u.hash||u.pathname==='/'||/[\\\s<>"']/.test(v.path))throw new AppError(400,'同じサイト内の完了専用ページを指定してください。クエリや個人情報は含めないでください');
 return {mode:'page',path:u.pathname.replace(/\/$/,'')};
}
export function trackingAccount(s:State,id:unknown){const a=s.accounts.find(a=>a.id===id&&!a.replacedBy);if(!a)throw new AppError(404,'SNSアカウントが見つかりません');return a;}
export function saveSiteTracking(s:State,a:Actor,input:Record<string,unknown>,local=false){
 assertRole(a,['owner','operator']);requireRecentAuthentication(a);
 const account=trackingAccount(s,input.accountId),old=account.siteTracking;
 if(input.revision!==(old?.revision||0))throw new AppError(409,'設定が更新されています。再読み込みしてください');
 const origin=siteOrigin(input.origin,local);
 if(typeof input.pixelId!=='string'||!/^\d{5,30}$/.test(input.pixelId)||!['install','existing'].includes(String(input.pixelMode))||typeof input.enabled!=='boolean')throw new AppError(400,'ピクセルIDと設置方法を確認してください');
 const inquiry=rule(input.inquiry,origin),application=rule(input.application,origin);
 if(inquiry.mode==='page'&&application.mode==='page'&&inquiry.path===application.path)throw new AppError(400,'問い合わせと応募は別の完了ページにしてください');
 account.siteTracking={revision:(old?.revision||0)+1,key:old?.key||randomBytes(24).toString('base64url'),origin,pixelId:input.pixelId,pixelMode:input.pixelMode as 'install'|'existing',enabled:input.enabled,inquiry,application,updatedAt:new Date().toISOString()};
 return account.siteTracking;
}
export function trackingCapability(workspaceId:string,accountId:string,c:SiteTracking){return `${workspaceId}.${accountId}.${c.key}`;}
export function parseTrackingCapability(value:unknown){if(typeof value!=='string'||!/^[-a-f0-9]{36}\.[-a-f0-9]{36}\.[A-Za-z0-9_-]{32}$/.test(value))throw new AppError(404,'計測設定が見つかりません');const [workspaceId,accountId,key]=value.split('.');return {workspaceId,accountId,key};}
export function verifiedTracking(s:State,accountId:string,key:string){const c=trackingAccount(s,accountId).siteTracking;if(!c||!equal(c.key,key))throw new AppError(404,'計測設定が見つかりません');return c;}
export function startTrackingTest(s:State,a:Actor,accountId:unknown,now=Date.now()){
 assertRole(a,['owner','operator']);const c=trackingAccount(s,accountId).siteTracking;if(!c)throw new AppError(400,'先に設定を保存してください');const challenge=randomBytes(24).toString('base64url');c.test={hash:testHash(challenge),expiresAt:new Date(now+600000).toISOString(),receipts:[]};return {challenge,expiresAt:c.test.expiresAt};
}
export function validTrackingTest(c:SiteTracking,challenge:unknown,now=Date.now()){
 return typeof challenge==='string'&&/^[A-Za-z0-9_-]{32}$/.test(challenge)&&!!c.test&&Date.parse(c.test.expiresAt)>now&&equal(c.test.hash,testHash(challenge));
}
export function recordTrackingTest(c:SiteTracking,body:Record<string,unknown>,origin:string,appOrigin:string,local=false,now=Date.now()){
 if(Object.keys(body).some(k=>!['challenge','kind','source'].includes(k))||!['loaded','page_view','inquiry','application'].includes(String(body.kind))||!['website','preview'].includes(String(body.source))||!validTrackingTest(c,body.challenge,now))throw new AppError(400,'テストの有効期限または内容を確認してください');
 const source=body.source as 'website'|'preview';if(origin!==(source==='preview'&&local?appOrigin:c.origin))throw new AppError(403,'計測元サイトを確認してください');
 if(source==='preview'&&!local)throw new AppError(403,'ローカルの動作確認専用です');
 const receipts=c.test!.receipts;if(!receipts.some(r=>r.kind===body.kind&&r.source===source)){if(receipts.length>=8)throw new AppError(429,'テストの受信上限です');receipts.push({kind:String(body.kind),source,at:new Date(now).toISOString()});}
}
export function publicTracking(c:SiteTracking){const {key,test,...safe}=c;void key;return {...safe,test:test?{expiresAt:test.expiresAt,receipts:test.receipts}:undefined};}
