import {clearSignalSession} from './logout-session';
import {kagimoLoginEnabled} from './login-mode';
import {kagimoSessionVerificationError} from "./session-errors";
import {assertWorkspaceContract} from './kagimo-contract';
import {mappedIdentity,currentGrants,administratorGrants} from './kagimo-identity';
import {kagimoClient,kagimoSettings,exchangeKagimo,kagimoLoginParameters} from './kagimo-oidc';
import * as oidc from 'openid-client';
import {createHash,randomBytes} from 'node:crypto';
import {cookies} from 'next/headers';
import type {Pool} from 'pg';
import {database} from './store';
import {AppError} from './model';
import {protect,reveal} from './platform';
import {sessionAlive,initialWorkspace,type WorkspaceGrant} from './kagimo-policy';

export const kagimoEnabled=kagimoLoginEnabled;
export async function pilotSubjectAllowed(subject:string,db:Pick<Pool,'query'>=database()){
 if(!kagimoEnabled())return false;
 const row=(await db.query("SELECT login_enabled,revoked_at FROM signal_identity.links WHERE issuer=$1 AND subject=$2",[kagimoSettings().issuer,subject])).rows[0];
 return Boolean(row?.login_enabled&&!row.revoked_at);
}
export async function hasKagimoSession(){return kagimoEnabled()&&Boolean((await cookies()).get('signal-kagimo-session')?.value);}
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const random=()=>randomBytes(32).toString('base64url');
const options=()=>({httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax' as const,path:'/'});
export async function startKagimo(){
 if(!kagimoEnabled())throw new AppError(404,'kagimo.ログインは有効になっていません。');
 const config=await kagimoClient(),s=kagimoSettings();
 const state=oidc.randomState(),nonce=oidc.randomNonce(),verifier=oidc.randomPKCECodeVerifier(),browser=random();
 const jar=await cookies();const old=jar.get('signal-kagimo-flow')?.value;
 if(old)await database().query('DELETE FROM signal_identity.login_flows WHERE browser_hash=$1',[digest(old)]);
 await database().query('INSERT INTO signal_identity.login_flows(state_hash,browser_hash,verifier_encrypted,nonce) VALUES($1,$2,$3,$4)',[digest(state),digest(browser),await protect(verifier),nonce]);
 jar.set('signal-kagimo-flow',browser,{...options(),maxAge:600});
 return oidc.buildAuthorizationUrl(config,{redirect_uri:s.callback,scope:'openid profile email offline_access',state,nonce,
 code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256',...kagimoLoginParameters()});
}
type Database=Pick<Pool,'query'|'connect'>;
export async function finishKagimo(request:Request){
 if(!kagimoEnabled())throw new AppError(404,'kagimo.ログインは有効になっていません。');
 let stage='settings';
 try {
 const s=kagimoSettings(),url=new URL(request.url),jar=await cookies();
 // Framework-internal host names do not override the configured public callback URL.
 const callback=new URL(s.callback);callback.search=url.search;
 const browser=jar.get('signal-kagimo-flow')?.value;const state=callback.searchParams.get('state');
 if(!browser||!state)throw new AppError(400,'ログイン要求を確認できません。');
 stage='flow';
 const flow=(await database().query(`DELETE FROM signal_identity.login_flows WHERE state_hash=$1 AND browser_hash=$2 AND expires_at>now() RETURNING *`,[digest(state),digest(browser)])).rows[0];
 jar.delete('signal-kagimo-flow');if(!flow)throw new AppError(400,'ログイン要求の有効期限が切れました。');
 stage='discovery';
 const config=await kagimoClient();
 stage='exchange';
 const {tokens,claims,user,email,authTime,accessToken,refreshToken}=await exchangeKagimo(config,callback,{verifier:await reveal(flow.verifier_encrypted),state,nonce:flow.nonce});
 stage='pilot';
 if(!await pilotSubjectAllowed(claims.sub))throw new AppError(403,'このアカウントはログイン連携の対象外です');
 stage='identity';
 const identity=await mappedIdentity(s.issuer,claims.sub,email,user.organizations);
 const selected=initialWorkspace(identity.workspaces);
 stage='contract';
 await assertWorkspaceContract(selected.id);
 stage='encrypt';
 const token=random();const [access,refresh]=await Promise.all([protect(accessToken),protect(refreshToken)]);
 const expires=new Date(Math.min(Date.now()+12*3600_000,authTime*1000+12*3600_000));
 const accessExpires=new Date(Date.now()+Math.min(tokens.expires_in||600,600)*1000);
 const previous=jar.get('signal-kagimo-session')?.value;
 if(previous)await database().query('UPDATE signal_identity.sessions SET revoked_at=now() WHERE token_hash=$1',[digest(previous)]);
 stage='session';
 await database().query(`INSERT INTO signal_identity.sessions(token_hash,issuer,subject,auth_subject,email,workspaces,access_encrypted,refresh_encrypted,auth_at,expires_at,access_expires_at,check_after)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,LEAST($11,now()+interval '9 minutes'))`,[digest(token),s.issuer,claims.sub,identity.subject,email,JSON.stringify(identity.workspaces),access,refresh,new Date(authTime*1000),expires,accessExpires]);
 jar.set('signal-kagimo-session',token,{...options(),maxAge:Math.max(0,Math.floor((expires.getTime()-Date.now())/1000))});
 jar.set('signal-workspace',selected.id,options());jar.delete('signal-session');
 return new URL('/dashboard',s.app);
 }catch(error){const e=error as {name?:string;code?:string;message?:string;cause?:{code?:string}};const code=[e.code,e.cause?.code].find(v=>typeof v==='string'&&/^[A-Z0-9_]{3,64}$/.test(v));const reason=['auth_time','nonce','signature','state','PKCE','JWT','refresh','permission denied','invalid input syntax'].find(v=>e.message?.includes(v));console.error('kagimo_login_stage_failed',{stage,name:e.name,code,reason});throw error;}
}
export async function readKagimoSession(){
 const token=(await cookies()).get('signal-kagimo-session')?.value;if(!token)throw new AppError(401,'kagimo.でログインしてください。');
 return validatedSession(digest(token));
}
export async function validatedSession(tokenHash:string,db:Database=database(),services={client:kagimoClient,reveal,protect}){
 const client=await db.connect();
 try{
  await client.query('BEGIN');
  const row=(await client.query(`SELECT s.* FROM signal_identity.sessions s JOIN signal_identity.links l ON l.issuer=s.issuer AND l.subject=s.subject AND l.auth_subject=s.auth_subject
    WHERE s.token_hash=$1 AND l.revoked_at IS NULL AND l.login_enabled FOR UPDATE OF s`,[tokenHash])).rows[0];
  if(!row||!kagimoEnabled()||!sessionAlive(row))throw new AppError(401,'ログインの有効期限が切れました。');
  if(new Date(row.check_after).getTime()<=Date.now()){
   const config=await services.client();let access=await services.reveal(row.access_encrypted),refresh=row.refresh_encrypted;
   let accessExpires=new Date(row.access_expires_at);
   if(accessExpires.getTime()<=Date.now()+60_000){
    const result=await oidc.refreshTokenGrant(config,await services.reveal(refresh));
    if(!result.access_token)throw new AppError(401,'もう一度kagimo.で本人確認してください。');
    access=result.access_token;
    accessExpires=new Date(Date.now()+Math.min(result.expires_in||600,600)*1000);
    row.access_encrypted=await services.protect(access);
    refresh=result.refresh_token?await services.protect(result.refresh_token):refresh;
   }
   const info=await oidc.fetchUserInfo(config,access,row.subject);
   if(info.email_verified!==true||typeof info.email!=='string'||info.email.toLowerCase()!==row.email.toLowerCase())throw new AppError(401,'kagimo.のアカウント情報が変わりました。もう一度本人確認してください。');
   // A separate transaction cannot share this locked session's connection. Only read binding/membership data on this client.
   const previous=initialWorkspace(row.workspaces);
   const refreshed=await currentGrants(client,row.issuer,row.auth_subject,info.organizations);
   const selected=initialWorkspace(refreshed);
   if(previous.id!==selected.id)throw new AppError(403,'ログイン先の会社が変わりました。もう一度本人確認してください。');
   row.workspaces=refreshed;
   await client.query(`UPDATE signal_identity.sessions SET workspaces=$2,access_encrypted=$3,refresh_encrypted=$4,access_expires_at=$5,check_after=LEAST($5,now()+interval '9 minutes') WHERE token_hash=$1`,[tokenHash,JSON.stringify(row.workspaces),row.access_encrypted,refresh,accessExpires]);
  }
  initialWorkspace(row.workspaces);
  if(row.workspaces[0]?.adminScope===true){const refreshed=await administratorGrants(client,row.auth_subject,initialWorkspace(row.workspaces));if(!refreshed)throw new AppError(403,'MOGCIA管理者の利用権限が変更されました。');row.workspaces=refreshed;}
  await client.query('UPDATE signal_identity.sessions SET last_seen_at=now() WHERE token_hash=$1',[tokenHash]);await client.query('COMMIT');
  return {subject:row.auth_subject as string,authAt:new Date(row.auth_at),workspaces:row.workspaces as WorkspaceGrant[]};
 }catch(error){await client.query('ROLLBACK');throw kagimoSessionVerificationError(error);}finally{client.release();}
}
export async function logoutKagimo(){
 await clearSignalSession(await cookies(),token=>database().query('UPDATE signal_identity.sessions SET revoked_at=now() WHERE token_hash=$1',[digest(token)]));
}
