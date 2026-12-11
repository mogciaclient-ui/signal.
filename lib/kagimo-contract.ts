import {createHash} from 'node:crypto';
import {AppError,type State} from './model';
import {database} from './store';
import {accountUsage} from './account-capacity';
type Scope={workspaceId:string;organizationId:string};
export type Contract={organization_id:string;product_id:'signal';subscription_id:string;status:string;can_login:boolean;revision:number;publication_epoch:string;limits:Record<string,number|null>};
let tokenCache:{key:string;value:Promise<string>;expires:number}|undefined;
const base='https://www.kagimo.app/api/v1';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function contractScope(workspace:string,env:Record<string,string|undefined>=process.env):Scope|null{
 if(env.KAGIMO_CONTRACT_PILOT_ENABLED!=='1')return null;
 let scopes:Scope[];
 try{scopes=JSON.parse(env.KAGIMO_CONTRACT_PILOT_SCOPE||'');}catch{throw new AppError(503,'契約連携の対象設定を確認してください');}
 if(!Array.isArray(scopes)||!scopes.length||scopes.some(s=>!s||!uuid.test(s.workspaceId)||!uuid.test(s.organizationId))||new Set(scopes.map(s=>s.workspaceId)).size!==scopes.length)throw new AppError(503,'契約連携の対象設定を確認してください');
 return scopes.find(s=>s.workspaceId===workspace)||null;
}
export function validateContract(input:unknown,scope:Scope):Contract{
 if(!input||typeof input!=='object'||Array.isArray(input))throw new AppError(503,'契約の確認結果が正しくありません');
 const value=input as Record<string,unknown>;
 if(value.organization_id!==scope.organizationId||value.product_id!=='signal'||(typeof value.subscription_id!=='string'||!uuid.test(value.subscription_id))||(typeof value.status!=='string'||!['active','suspended','ended'].includes(value.status))||typeof value.can_login!=='boolean'||(typeof value.revision!=='number'||!Number.isSafeInteger(value.revision))||value.revision<1||typeof value.publication_epoch!=='string'||!/^\d+$/.test(value.publication_epoch)||!value.limits||!Object.hasOwn(value.limits,'sns_accounts')||typeof value.limits!=='object'||Array.isArray(value.limits)||Object.values(value.limits).some(v=>v!==null&&(!Number.isSafeInteger(v)||Number(v)<0)))throw new AppError(503,'契約の確認結果が正しくありません');
 return value as Contract;
}
async function json(response:Response){
 if(!response.ok)throw new AppError(503,'kagimoで契約を確認できません 管理者に連絡してください');
 const reader=response.body?.getReader();if(!reader)throw new AppError(503,'契約の確認結果がありません');
 const chunks:Uint8Array[]=[];let length=0;
 try{while(true){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>16384){await reader.cancel();throw new AppError(503,'契約の確認結果が大きすぎます');}chunks.push(part.value);}}finally{reader.releaseLock();}
 const text=Buffer.concat(chunks).toString('utf8');
 try{return JSON.parse(text);}catch{throw new AppError(503,'契約の確認結果が正しくありません');}
}
export async function workspaceContract(workspace:string,services:{fetch:typeof fetch;env:Record<string,string|undefined>;db:()=>Pick<ReturnType<typeof database>,'query'>}={fetch:fetch,env:process.env,db:()=>database()}):Promise<Contract|null>{
 const scope=contractScope(workspace,services.env);if(!scope)return null;
 const binding=await services.db().query('SELECT 1 FROM signal_identity.workspace_bindings WHERE issuer=$1 AND organization_id=$2 AND workspace_id=$3 AND active',['https://www.kagimo.app',scope.organizationId,workspace]);
 if(!binding.rowCount)throw new AppError(503,'会社とワークスペースの対応付けを確認してください');
 const id=services.env.KAGIMO_CONTRACT_CLIENT_ID,secret=services.env.KAGIMO_CONTRACT_CLIENT_SECRET;
 if(!id||!secret)throw new AppError(503,'契約連携の認証が未設定です');
 try{
  // Only the five-minute M2M token may be cached in future; contract decisions
  // themselves are deliberately fetched on every operation during the pilot.
  const cacheKey=createHash('sha256').update(id+':'+secret).digest('hex');
  if(!tokenCache||tokenCache.key!==cacheKey||tokenCache.expires<=Date.now()){
   const value=(async()=>{const token=await json(await services.fetch(base+'/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(id+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)}));
    if(typeof token.access_token!=='string'||token.token_type!=='Bearer')throw new AppError(503,'契約連携の認証結果を確認してください');return token.access_token as string;})();
   tokenCache={key:cacheKey,value,expires:Date.now()+240000};
   void value.catch(()=>{if(tokenCache?.value===value)tokenCache=undefined;});
  }
  const accessToken=await tokenCache.value;
  return validateContract(await json(await services.fetch(base+`/organizations/${scope.organizationId}/subscriptions/signal`,{headers:{Authorization:'Bearer '+accessToken},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)})),scope);
 }catch(e){if(e instanceof AppError)throw e;throw new AppError(503,'kagimoで契約を確認できません 時間をおいて再試行してください');}
}
export class ContractStopped extends AppError{}
export async function assertWorkspaceContract(workspace:string){requireContract(await workspaceContract(workspace));}
export function requireContract(contract:Contract|null){
 if(contract&&(!contract.can_login||contract.status!=='active'))throw new ContractStopped(403,'Signalの契約は停止中または期間外です 会社の管理者に連絡してください');
}
export function holdPreviousReservations(state:State,contract:Contract|null){
 if(!contract)return;
 for(const post of state.posts){
  if(!['scheduled','publishing'].includes(post.status)||post.contractEpoch===contract.publication_epoch)continue;
  const uncertain=Boolean(post.publishRequestedAt||post.zernioPostId||post.externalId);
  post.status=uncertain?'failed':'draft';post.approvedVersion=null;post.leaseUntil=null;post.scheduledAt=null;post.version++;
  post.lastError=uncertain?'契約の変更前に公開処理が始まっています SNS側の公開結果を照合してください':'契約が停止・変更されたため予約を保留しました 内容を確認して再承認・再予約してください';
 }
}
export function stampReservations(before:State,state:State,contract:Contract|null,system=false){
 if(!contract||system)return;
 for(const p of state.posts)if(p.status==='scheduled'&&before.posts.find(old=>old.id===p.id)?.status!=='scheduled')p.contractEpoch=contract.publication_epoch;
}
export function requireAccountLimit(before:State,state:State,contract:Pick<Contract,"limits">|null){
 if(!contract)return;
 const old=accountUsage(before),next=accountUsage(state);
 for(const key of ['sns_accounts','instagram_accounts','facebook_accounts','tiktok_accounts'] as const){const limit=contract.limits[key];if(limit!==undefined&&limit!==null&&next[key]>old[key]&&next[key]>limit)throw new AppError(403,'SNS接続数が契約上限に達しています。既存の接続は維持し、新しい追加だけを止めました');}
}
