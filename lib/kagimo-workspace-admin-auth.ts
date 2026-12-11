import {createPublicKey,createHash,verify} from 'node:crypto';
import {AppError} from './model';
export function workspaceManagementPrincipal(header:string|null,body:string,env:NodeJS.ProcessEnv=process.env,now=Math.floor(Date.now()/1000)){
 if(env.KAGIMO_IDENTITY_ADMIN_ENABLED!=='1')throw new AppError(404,'APIが見つかりません');
 try{
  if(!header?.startsWith('Bearer ')||header.length>8192)throw Error();
  const parts=header.slice(7).split('.');if(parts.length!==3||parts.some(p=>!/^[A-Za-z0-9_-]+$/.test(p)))throw Error();
  const h=JSON.parse(Buffer.from(parts[0],'base64url').toString()),c=JSON.parse(Buffer.from(parts[1],'base64url').toString());
  if(h.alg!=='RS256'||h.typ!=='JWT'||h.kid!==env.KAGIMO_IDENTITY_ADMIN_KEY_ID||h.crit)throw Error();
  const key=createPublicKey(env.KAGIMO_IDENTITY_ADMIN_PUBLIC_KEY!.replace(/\\n/g,'\n'));
  if(key.asymmetricKeyType!=='rsa'||(key.asymmetricKeyDetails?.modulusLength||0)<2048||!verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),key,Buffer.from(parts[2],'base64url')))throw Error();
  if(c.iss!=='https://www.kagimo.app'||c.aud!=='https://signal-tool.com/api/management/workspace-links'||c.sub!=='kagimo-identity-admin'||c.scope!=='signal:workspace:manage'||c.actor_role!=='owner')throw Error();
  if(!Number.isSafeInteger(c.iat)||!Number.isSafeInteger(c.exp)||c.iat>now+5||c.exp<=now||c.exp-c.iat>60||c.exp<=c.iat||now-c.iat>65||!Number.isSafeInteger(c.auth_time)||c.auth_time>now+5||now-c.auth_time>600)throw Error();
  if(typeof c.actor_subject!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(c.actor_subject)||c.body_sha256!==createHash('sha256').update(body).digest('hex'))throw Error();
  return c.actor_subject as string;
 }catch{throw new AppError(403,'管理APIの認証を確認してください');}
}
