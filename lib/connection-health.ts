import { AppError, assertRole, demo, type Actor, type Account } from "./model";
import { accountPlatform, directInstagram } from "./accounts";
import { withState } from "./store";
import { zernioRequest } from "./zernio";
import { graph, reveal } from "./platform";
export type ConnectionCheck = NonNullable<Account["connectionCheck"]>;
type Health = { accountId: string; platform: string; status: "healthy"|"warning"|"error"; tokenStatus?: {valid:boolean}; permissions?: {canPost?:boolean;canFetchAnalytics?:boolean} };
const services = { store: withState, request: zernioRequest, sample: demo,
  native: async (account: Account) => {
    if (!account.tokenEncrypted) throw new AppError(409,"再接続が必要です。");
    const result=await graph<{id:string;username:string}>(`${account.externalId}?fields=id,username`,await reveal(account.tokenEncrypted));
    if(result.id!==account.externalId) throw new AppError(409,"接続先が一致しません。");
  },
};
export async function checkConnection(actor: Actor, id: unknown, svc=services): Promise<ConnectionCheck> {
  const account=await svc.store(actor,false,s=>{
    assertRole(actor,["owner","operator","editor","approver"]);
    const a=s.accounts.find(a=>a.id===id);
    if(!a) throw new AppError(404,"このワークスペースの接続を選択してください。");
    return structuredClone(a);
  });
  if(svc.sample()) throw new AppError(400,"サンプル環境では実際の接続確認を行いません。");
  let check:ConnectionCheck;
  const checkedAt=new Date().toISOString();
  try {
    if(directInstagram(account)) {
      await svc.native(account);
      check={checkedAt,status:"verified",message:"Instagramへのアクセスを確認しました"};
    } else if(account.zernio) {
      const health=await svc.request<Health>(actor,account,`accounts/${encodeURIComponent(account.zernio.accountId)}/health`);
      if(health.accountId!==account.zernio.accountId || health.platform!==accountPlatform(account) || !["healthy","warning","error"].includes(health.status)) throw new AppError(502,"接続先を照合できませんでした。");
      const attention=health.status!=="healthy" || health.tokenStatus?.valid!==true || health.permissions?.canPost===false || health.permissions?.canFetchAnalytics===false;
      check={checkedAt,status:attention?"attention":"verified",message:attention?"接続先から要確認の状態が返されました。再接続または権限の確認が必要です":"SNSへの接続と認証状態を確認しました",
        ...(typeof health.permissions?.canPost==="boolean"?{canPost:health.permissions.canPost}:{}),
        ...(typeof health.permissions?.canFetchAnalytics==="boolean"?{canFetchAnalytics:health.permissions.canFetchAnalytics}:{}),
      };
    } else throw new AppError(400,"接続方法を確認してください。");
  } catch (error) {
    const denied=error instanceof AppError && [401,403,409].includes(error.status);
    check={checkedAt,status:denied?"attention":"unavailable",message:denied?"接続先の認証を確認できません。再接続してください":"今は接続先の応答を確認できません。時間を置いて再確認してください"};
  }
  await svc.store(actor,true,s=>{
    assertRole(actor,["owner","operator","editor","approver"]);
    const current=s.accounts.find(a=>a.id===account.id);
    if(!current || current.externalId!==account.externalId || current.zernio?.accountId!==account.zernio?.accountId || current.status!==account.status) throw new AppError(409,"接続が変更されました。再読み込みしてください。");
    current.connectionCheck=check;
  });
  return check;
}
