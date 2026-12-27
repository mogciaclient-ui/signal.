import {unrepliedComments} from "./comment-status";
import {websiteResults,type WebsiteResults} from "./ads-website-results";
import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { accountPlatform } from "./accounts";
import { AppError, assertRole, demo, type Actor, type Account } from "./model";
import { withState } from "./store";
import {
  authorizeZernioAccount,
  zernioRequest,
  zernioSettings,
} from "./zernio";
export type CommentPost = {
  id: string;
  content: string;
  commentCount: number;
  unreplied?:{count:number|null;partial:boolean};
  proof: string;
};
export type Comment = {
  id: string;
  message: string;
  createdTime?: string;
  from?: { username?: string; name?: string };
  canReply: boolean;
  replies?: Comment[];
  repliesHasMore?: boolean;
};
type Inbox = {
  data: {
    id: string;
    accountId: string;
    platform: string;
    content?: string;
    commentCount: number;
    isAd?: boolean;
  }[];
  pagination?: { hasMore: boolean; nextCursor?: string };
  meta?: { accountsFailed?: number };
};
export type Thread = {
  comments: Comment[];
  comment?: Comment;
  pagination?: { hasMore: boolean; cursor?: string };
  meta: { accountId: string; platform: string };
};
export type AdAccount = {
  id: string;
  name: string;
  currency: string;
  timezoneName?: string;
};
export type AdCampaign={id:string;name:string;status:string;campaignStatus:string;reviewStatus:string;adCount:number|null};
export type AdRow = {
  website?: WebsiteResults;
  campaign_id: string;
  campaign_name: string;
  publisher_platform: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  ctr?: string;
  cpc?: string;
  cpm?: string;
};
export type EngagementServices = {
  store: typeof withState;
  request: typeof zernioRequest;
  sample: () => boolean;
};
const services: EngagementServices = {
  store: withState,
  request: zernioRequest,
  sample: demo,
};
function text(value: unknown, max = 200) {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > max ||
    Array.from(value).some((c) => c.charCodeAt(0) < 32)
  )
    throw new AppError(400, "入力内容を確認してください。");
  return value;
}
function cursor(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  return text(value, 4096);
}
async function instagram(actor: Actor, id: unknown, svc: EngagementServices) {
  return svc.store(actor, false, async (s) => {
    const a = s.accounts.find((a) => a.id === id);
    if (!a || accountPlatform(a) !== "instagram" || a.status !== "connected")
      throw new AppError(404, "接続中のInstagramを選んでください。");
    await authorizeZernioAccount(actor, a);
    return a;
  });
}
function sign(actor: Actor, a: Account, postId: string) {
  return createHmac("sha256", zernioSettings().key!)
    .update(
      JSON.stringify([actor.workspaceId, a.id, a.zernio!.accountId, postId]),
    )
    .digest("hex");
}
function verify(actor: Actor, a: Account, postId: string, proof: unknown) {
  const expected = sign(actor, a, postId);
  if (
    typeof proof !== "string" ||
    !/^[a-f0-9]{64}$/.test(proof) ||
    !timingSafeEqual(Buffer.from(proof), Buffer.from(expected))
  )
    throw new AppError(403, "投稿一覧を読み込み直してください。");
}
function cleanComment(c: Comment, depth = 0): Comment {
  return {
    id: text(c.id),
    message: String(c.message || "").slice(0, 10000),
    createdTime: c.createdTime,
    from: { username: c.from?.username, name: c.from?.name },
    canReply: c.canReply === true,
    replies:
      depth < 1 ? c.replies?.map((r) => cleanComment(r, depth + 1)) : undefined,
    repliesHasMore: c.repliesHasMore,
  };
}
export async function commentPosts(
  actor: Actor,
  input: Record<string, unknown>,
  svc = services,
) {
  const a = await instagram(actor, input.accountId, svc);
  if(input.cached===true && a.commentCache){const cached=a.commentCache;return {...cached,posts:cached.posts.map(p=>({...p,proof:sign(actor,a,p.id)})),cached:true};}
  const q = new URLSearchParams({
    profileId: a.zernio!.profileId,
    accountId: a.zernio!.accountId,
    platform: "instagram",
    limit: "20",
    sortBy: "date",
    sortOrder: "desc",
  });
  const next = cursor(input.cursor);
  if (next) q.set("cursor", next);
  const r = await svc.request<Inbox>(actor, a, `inbox/comments?${q}`);
  if (!Array.isArray(r.data))
    throw new AppError(502, "コメント一覧を読み取れませんでした。");
  const result = {
    posts: r.data
      .filter(
        (p) =>
          p.accountId === a.zernio!.accountId &&
          p.platform === "instagram" &&
          !p.isAd,
      )
      .map((p) => ({
        id: text(p.id),
        content: String(p.content || "").slice(0, 1000),
        commentCount: p.commentCount,
        proof: sign(actor, a, p.id),
      })),
    nextCursor: r.pagination?.hasMore ? r.pagination.nextCursor : undefined,
    partial: !!r.meta?.accountsFailed,
  };
  const capturedAt=new Date().toISOString();
  if(!input.cursor&&!result.partial)await svc.store(actor,true,s=>{const target=s.accounts.find(x=>x.id===a.id);if(target)target.commentCache={posts:result.posts.map(({proof,...p})=>{void proof;return p}),nextCursor:result.nextCursor,capturedAt}});
  return {...result,capturedAt};
}
async function threadRequest(
  actor: Actor,
  a: Account,
  input: Record<string, unknown>,
  svc: EngagementServices,
) {
  const postId = text(input.postId);
  verify(actor, a, postId, input.proof);
  const q = new URLSearchParams({
    accountId: a.zernio!.accountId,
    limit: "50",
  });
  const next = cursor(input.cursor);
  if (next) q.set("cursor", next);
  if (input.commentId) q.set("commentId", text(input.commentId));
  const r = await svc.request<Thread>(
    actor,
    a,
    `inbox/comments/${encodeURIComponent(postId)}?${q}`,
  );
  if (
    r.meta?.accountId !== a.zernio!.accountId ||
    r.meta?.platform !== "instagram" ||
    !Array.isArray(r.comments)
  )
    throw new AppError(502, "コメントの接続先を確認できませんでした。");
  return {
    comments: r.comments.map((c) => cleanComment(c)),
    comment: r.comment ? cleanComment(r.comment) : undefined,
    pagination: r.pagination,
  };
}
export async function commentThread(
  actor: Actor,
  input: Record<string, unknown>,
  svc = services,
) {
  const a = await instagram(actor, input.accountId, svc);
  const result=await threadRequest(actor,a,input,svc);
  const unreplied=unrepliedComments(result.comments,a.username,!!result.pagination?.hasMore||!!input.cursor);
  if(!input.cursor)await svc.store(actor,true,s=>{const cached=s.accounts.find(x=>x.id===a.id)?.commentCache?.posts.find(p=>p.id===input.postId);if(cached)cached.unreplied=unreplied});
  return {...result,unreplied};
}
export async function replyComment(
  actor: Actor,
  input: Record<string, unknown>,
  svc = services,
) {
  const a = await instagram(actor, input.accountId, svc);
  await svc.store(actor, false, () =>
    assertRole(actor, ["owner", "editor", "approver"]),
  );
  if (svc.sample())
    throw new AppError(400, "サンプル環境から返信は送信しません。");
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (
    !message ||
    message.length > 2200 ||
    Array.from(message).some(
      (c) => c.charCodeAt(0) < 32 && !"\n\t\r".includes(c),
    )
  )
    throw new AppError(400, "返信は1〜2200文字で入力してください。");
  const requestId = text(input.requestId);
  if (!/^[a-f0-9-]{36}$/.test(requestId))
    throw new AppError(400, "送信IDが不正です。");
  const commentId = text(input.commentId);
  const thread = await threadRequest(
    actor,
    a,
    { ...input, commentId, cursor: undefined },
    svc,
  );
  if (thread.comment?.id !== commentId || !thread.comment.canReply)
    throw new AppError(400, "このコメントには返信できません。");
  const job =
    "comment-reply:" +
    createHash("sha256")
      .update(JSON.stringify([a.id, input.postId, commentId, message]))
      .digest("hex");
  const existing = await svc.store(actor, true, (s) => {
    assertRole(actor, ["owner", "editor", "approver"]);
    const old = s.runs.find((r) => r.id === requestId);
    if (old) {
      if (old.accountId !== a.id || old.job !== job)
        throw new AppError(409, "送信IDが使用済みです。");
      if (old.status === "success") return true;
      throw new AppError(
        409,
        "返信の送信結果を確認中です。Instagramの返信を確認し、重ねて送信しないでください。",
      );
    }
    s.runs.push({
      id: requestId,
      job,
      accountId: a.id,
      status: "running",
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: null,
    });
    return false;
  });
  if (existing) return { success: true };
  try {
    const r = await svc.request<{ success: boolean }>(
      actor,
      a,
      `inbox/comments/${encodeURIComponent(text(input.postId))}`,
      { accountId: a.zernio!.accountId, commentId, message },
      requestId,
    );
    if (r.success !== true)
      throw new AppError(502, "返信の送信結果を確認できませんでした。");
    await svc.store(actor, true, (s) => {
      const run = s.runs.find((r) => r.id === requestId)!;
      const cached=s.accounts.find(x=>x.id===a.id)?.commentCache?.posts.find(p=>p.id===input.postId);if(cached)delete cached.unreplied;
      run.status = "success";
      run.finishedAt = new Date().toISOString();
    });
    return { success: true };
  } catch {
    await svc.store(actor, true, (s) => {
      const run = s.runs.find((r) => r.id === requestId)!;
      run.status = "unknown";
      run.finishedAt = new Date().toISOString();
      run.error = "送信結果の確認が必要です。";
    });
    throw new AppError(
      502,
      "送信結果を確認できません。Instagramで返信を確認してください。自動では再送信しません。",
    );
  }
}
async function adConnection(actor: Actor, svc: EngagementServices, id: unknown) {
  return svc.store(actor, false, async (s) => {
    const target=s.accounts.find(a=>a.id===id&&!a.replacedBy&&["instagram","facebook"].includes(accountPlatform(a))&&a.status==="connected");
    if(!target)throw new AppError(404,"接続中のInstagramを選択してください");
    const shared=target.adsConnection;
    const a = shared ? {...target,zernio:{accountId:shared.accountId,profileId:shared.profileId}} : undefined;
    if (!a)
      throw new AppError(
        503,
        "「広告アカウントを接続」から、広告を閲覧できるFacebookで接続してください。",
      );
    await authorizeZernioAccount(actor, a);
    return a;
  });
}
async function ads(actor: Actor, a: Account, svc: EngagementServices) {
  const r = await svc.request<{ accounts: AdAccount[] }>(
    actor,
    a,
    `ads/accounts?accountId=${encodeURIComponent(a.zernio!.accountId)}`,
  );
  if (!Array.isArray(r.accounts))
    throw new AppError(502, "広告アカウント一覧を取得できませんでした。");
  const allowed=new Set(a.adsConnection?.adAccountIds||[]);
  const business=await svc.store(actor,false,s=>s.workspace.profile?.name||s.workspace.name);
  return r.accounts.filter(x=>allowed.has(x.id)).map(x=>({id:x.id,name:business,currency:x.currency,timezoneName:x.timezoneName}));
}
/** Bind a provider-accessible ID only after an authorized person confirms its company. */
export async function bindAdAccount(actor:Actor,input:Record<string,unknown>,svc=services){
 await svc.store(actor,false,()=>assertRole(actor,['admin','operator','owner']));
 if(input.confirmOwnership!==true||typeof input.adAccountId!=='string'||!/^act_\d{1,30}$/.test(input.adAccountId))throw new AppError(400,'この会社が使用する広告アカウントIDを確認してください');
 const account=await adConnection(actor,svc,input.accountId),remote=await svc.request<{accounts:AdAccount[]}>(actor,account,`ads/accounts?accountId=${encodeURIComponent(account.zernio!.accountId)}`);
 if(!remote.accounts?.some(x=>x.id===input.adAccountId))throw new AppError(403,'接続中の権限ではこの広告アカウントを確認できません');
 await svc.store(actor,true,s=>{assertRole(actor,['admin','operator','owner']);const target=s.accounts.find(a=>a.id===input.accountId&&!a.replacedBy);if(!target?.adsConnection||target.adsConnection.accountId!==account.adsConnection?.accountId||target.adsConnection.profileId!==account.adsConnection?.profileId)throw new AppError(409,'広告接続が変更されました');const ids=target.adsConnection.adAccountIds||[];if(ids.length>=20&&!ids.includes(String(input.adAccountId)))throw new AppError(400,'登録できる広告アカウントは20件までです');target.adsConnection.adAccountIds=[...new Set([...ids,String(input.adAccountId)])];});
 return adAccounts(actor,input,svc);
}
export async function adAccounts(
  actor: Actor,
  input: Record<string, unknown>,
  svc = services,
) {
  const a = await adConnection(actor, svc, input.accountId);
  return { accounts: await ads(actor, a, svc) };
}
export async function adCampaigns(actor:Actor,input:Record<string,unknown>,svc=services){
 const a=await adConnection(actor,svc,input.accountId);
 const selected=(await ads(actor,a,svc)).find(x=>x.id===input.adAccountId);
 if(!selected)throw new AppError(403,'接続済みの広告アカウントを選択してください。');
 const page=Number(input.page??1);if(!Number.isInteger(page)||page<1||page>100)throw new AppError(400,'広告一覧のページを確認してください');
 const q=new URLSearchParams({accountId:a.zernio!.accountId,adAccountId:selected.id,includeEmpty:'true',limit:'20',page:String(page)});
 const result=await svc.request<{campaigns:Record<string,unknown>[];pagination?:{page:number;pages:number}}>(actor,a,`ads/campaigns?${q}`);
 if(!Array.isArray(result.campaigns))throw new AppError(502,'広告の配信状況を取得できませんでした');
 const campaigns:AdCampaign[]=result.campaigns.filter(c=>c.platformAdAccountId===selected.id&&typeof c.platformCampaignId==='string'&&/^\d{1,32}$/.test(c.platformCampaignId)).map(c=>({id:String(c.platformCampaignId),name:String(c.campaignName||c.name||'名称未設定').slice(0,300),status:typeof c.platformCampaignStatus==='string'&&['PAUSED','DELETED','ARCHIVED'].includes(c.platformCampaignStatus.toUpperCase())?c.platformCampaignStatus.slice(0,60):typeof c.status==='string'?c.status.slice(0,60):'unknown',campaignStatus:typeof c.platformCampaignStatus==='string'?c.platformCampaignStatus.slice(0,60):'unknown',reviewStatus:typeof c.reviewStatus==='string'?c.reviewStatus.slice(0,60):'unknown',adCount:Number.isSafeInteger(c.adCount)&&Number(c.adCount)>=0?Number(c.adCount):null}));
 return {campaigns,nextPage:result.pagination&&Number.isInteger(result.pagination.pages)&&result.pagination.pages>page&&page<100?page+1:null,capturedAt:new Date().toISOString()};
}
function dateRange(from: unknown, to: unknown) {
  const f = text(from),
    t = text(to);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(f) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(t) ||
    !Number.isFinite(Date.parse(f)) ||
    !Number.isFinite(Date.parse(t)) ||
    new Date(f).toISOString().slice(0, 10) !== f ||
    new Date(t).toISOString().slice(0, 10) !== t ||
    t < f ||
    Date.parse(t) - Date.parse(f) > 90 * 86400000
  )
    throw new AppError(400, "集計期間は正しい日付で90日以内にしてください。");
  return { from: f, to: t };
}
export async function adReport(
  actor: Actor,
  input: Record<string, unknown>,
  svc = services,
) {
  const platform=await svc.store(actor,false,s=>accountPlatform(s.accounts.find(x=>x.id===input.accountId)));
  const placements=input.placements==="all"?["instagram","facebook"]:[platform];
  const a = await adConnection(actor, svc, input.accountId);
  const selected = (await ads(actor, a, svc)).find(
    (x) => x.id === input.adAccountId,
  );
  if (!selected)
    throw new AppError(403, "接続済みの広告アカウントを選択してください。");
  const range = dateRange(input.fromDate, input.toDate);
  const q = new URLSearchParams({
    accountId: a.zernio!.accountId,
    objectId: selected.id,
    level: "campaign",
    fields: "campaign_id,campaign_name,spend,impressions,clicks,ctr,cpc,cpm,outbound_clicks,actions",
    actionBreakdowns: "action_type",
    breakdowns: "publisher_platform",
    filtering: JSON.stringify([
      { field: "publisher_platform", operator: "IN", value: placements },
    ]),
    fromDate: range.from,
    toDate: range.to,
    timeIncrement: "all_days",
    limit: "100",
  });
  const next = cursor(input.cursor);
  if (next) q.set("after", next);
  const r = await svc.request<{ data: (AdRow & {actions?:unknown;outbound_clicks?:unknown})[]; paging?: { after?: string } }>(
    actor,
    a,
    `ads/insights?${q}`,
  );
  if (!Array.isArray(r.data))
    throw new AppError(502, "広告成果を取得できませんでした。");
  const rows = r.data
    .filter((row) => placements.includes(row.publisher_platform))
    .map((row) => {
      const result: AdRow = {
        campaign_id: String(row.campaign_id),
        campaign_name: String(row.campaign_name || "名称未設定"),
        publisher_platform: row.publisher_platform,
        website: websiteResults(row),
      };
      for (const key of [
        "spend",
        "impressions",
        "clicks",
        "ctr",
        "cpc",
        "cpm",
      ] as const) {
        const v = row[key];
        if (
          v !== undefined &&
          v !== null &&
          Number.isFinite(Number(v)) &&
          Number(v) >= 0
        )
          result[key] = String(v);
      }
      return result;
    });
  return {
    account: selected,
    rows,
    nextCursor: r.paging?.after || undefined,
    range,
    scope:
      placements.length===2?"Instagram・Facebookの配信成果":`この広告アカウントの${platform==="facebook"?"Facebook":"Instagram"}配信分`,
  };
}
