import * as oidc from 'openid-client';
import {AppError} from './model';
export const KAGIMO_LOGIN_MAX_AGE=600;
export const kagimoLoginParameters=()=>({max_age:String(KAGIMO_LOGIN_MAX_AGE),prompt:'consent'});
export function kagimoSettings(){
 const app=process.env.APP_URL,issuer=process.env.KAGIMO_ISSUER,clientId=process.env.KAGIMO_CLIENT_ID;
 if(!app||!issuer||!clientId)throw new AppError(503,'kagimo.の接続設定が完了していません。');
 const a=new URL(app),i=new URL(issuer);
 const local=process.env.NODE_ENV!=='production'&&[a,i].every(u=>['localhost','127.0.0.1'].includes(u.hostname));
 if(!local&&(a.protocol!=='https:'||i.origin!=='https://www.kagimo.app'||i.pathname!=='/'))throw new AppError(503,'kagimo.の接続先が正しくありません。');
 return {app:a.origin,issuer:i.origin,clientId,callback:`${a.origin}/api/kagimo/callback`,local};
}
let configuration:Promise<oidc.Configuration>|undefined;
export async function kagimoClient(){
 const s=kagimoSettings();
 configuration ||= oidc.discovery(new URL(s.issuer),s.clientId,{redirect_uris:[s.callback],token_endpoint_auth_method:'none'},oidc.None(),
 {execute:s.local?[oidc.allowInsecureRequests,oidc.enableNonRepudiationChecks]:[oidc.enableNonRepudiationChecks],timeout:10}).catch(error=>{configuration=undefined;throw error;});
 return configuration;
}

export async function exchangeKagimo(config:oidc.Configuration,callback:URL,expected:{state:string;nonce:string;verifier:string}){
 const tokens=await oidc.authorizationCodeGrant(config,callback,{pkceCodeVerifier:expected.verifier,expectedState:expected.state,expectedNonce:expected.nonce,maxAge:KAGIMO_LOGIN_MAX_AGE,idTokenExpected:true});
 const claims=tokens.claims();
 if(!claims||!tokens.access_token||!tokens.refresh_token||typeof claims.auth_time!=='number'||!Number.isFinite(claims.auth_time)||claims.auth_time>Date.now()/1000+5){console.error('kagimo_token_fields_invalid',{claims:!!claims,access:!!tokens.access_token,refresh:!!tokens.refresh_token,authTime:typeof claims?.auth_time==='number',future:typeof claims?.auth_time==='number'&&claims.auth_time>Date.now()/1000+5});throw new AppError(403,'kagimo.の本人確認結果を確認できません。');}
 const user=await oidc.fetchUserInfo(config,tokens.access_token,claims.sub);
 if(user.email_verified!==true||typeof user.email!=='string')throw new AppError(403,'確認済みのメールアドレスが必要です。');
 return {tokens,claims,user,email:user.email,authTime:claims.auth_time,accessToken:tokens.access_token,refreshToken:tokens.refresh_token};
}
