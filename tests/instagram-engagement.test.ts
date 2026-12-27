import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { importZernioAccounts } from "../lib/zernio";
import {
  commentPosts,
  commentThread,
  replyComment,
  adAccounts,
  bindAdAccount,
  adCampaigns,
  adReport,
  type EngagementServices,
} from "../lib/instagram-engagement";
import type { Actor } from "../lib/model";
const actor: Actor = {
  workspaceId: DEMO_WORKSPACE,
  subject: "owner",
  role: "owner",
};
Object.assign(process.env, { NODE_ENV: "production" });
process.env.ZERNIO_API_KEY = "test-key";
process.env.ZERNIO_PROFILE_ID = "a".repeat(24);
process.env.ZERNIO_WORKSPACE_ID = DEMO_WORKSPACE;
function fixture() {
  const s = seed();
  const profileId = process.env.ZERNIO_PROFILE_ID!;
  importZernioAccounts(s, actor, [
    {
      _id: "1".repeat(24),
      platform: "instagram",
      username: s.accounts[0].username,
      profileId,
    },
    { _id: "2".repeat(24), platform: "facebook", username: "Page", profileId },
  ]);
  s.accounts[0].adsConnection={accountId:"2".repeat(24),profileId,connectedAt:new Date().toISOString(),adAccountIds:["act_1"]};
  let writes = 0;
  const paths: string[] = [];
  let fail = false;
  const svc: EngagementServices = {
    sample: () => false,
    store: (async (_a, _m, fn) => fn(s)) as EngagementServices["store"],
    request: (async (_a, account, path, body) => {
      paths.push(path);
      if (body) {
        writes++;
        if (fail) throw Error("timeout");
        return { success: true };
      }
      if (path.startsWith("inbox/comments?"))
        return {
          data: [
            {
              id: "post1",
              accountId: "1".repeat(24),
              platform: "instagram",
              content: "caption",
              commentCount: 1,
            },
            {
              id: "foreign",
              accountId: "9".repeat(24),
              platform: "instagram",
              commentCount: 1,
            },
          ],
        };
      if (path.startsWith("inbox/comments/"))
        return {
          comments: [],
          comment: { id: "comment1", message: "Hello", canReply: true },
          meta: { accountId: account.zernio!.accountId, platform: "instagram" },
        };
      if (path.startsWith("ads/accounts"))
        return { accounts: [{ id: "act_1", name: "Ads", currency: "JPY" }] };
      return {
        data: [
          {
            campaign_id: "1",
            campaign_name: "IG",
            publisher_platform: "instagram",
            spend: "20",
            outbound_clicks:[{action_type:"outbound_click",value:"9"}],
            actions:[{action_type:"landing_page_view",value:"6"},{action_type:"offsite_conversion.fb_pixel_lead",value:"2"}],
          },
          { campaign_id: "2", publisher_platform: "facebook", spend: "99" },
        ],
        paging: { after: null },
      };
    }) as EngagementServices["request"],
  };
  return {
    s,
    svc,
    paths,
    get writes() {
      return writes;
    },
    set fail(v: boolean) {
      fail = v;
    },
  };
}
test("comments are scoped to the connected Instagram and thread proofs reject foreign posts", async () => {
  const f = fixture();
  const input = { accountId: f.s.accounts[0].id };
  const r = await commentPosts(actor, input, f.svc);
  assert.equal(r.posts.length, 1);
  await assert.rejects(
    commentThread(
      actor,
      { ...input, postId: "foreign", proof: r.posts[0].proof },
      f.svc,
    ),
  );
  await assert.rejects(commentPosts(actor, { accountId: "foreign" }, f.svc));
  assert.equal(f.writes, 0);
});
test("reply requires a writing role, valid scoped thread, and never resends a completed request", async () => {
  const f = fixture(),
    accountId = f.s.accounts[0].id;
  const p = (await commentPosts(actor, { accountId }, f.svc)).posts[0];
  const input = {
    accountId,
    postId: p.id,
    proof: p.proof,
    commentId: "comment1",
    message: "Thank you",
    requestId: crypto.randomUUID(),
  };
  await assert.rejects(
    replyComment({ ...actor, role: "viewer" }, input, f.svc),
  );
  assert.equal(f.writes, 0);
  await replyComment(actor, input, f.svc);
  await replyComment(actor, input, f.svc);
  assert.equal(f.writes, 1);
  await assert.rejects(
    replyComment(actor, { ...input, message: "changed" }, f.svc),
  );
});
test("uncertain replies and demo replies cannot silently send again", async () => {
  const f = fixture(),
    accountId = f.s.accounts[0].id;
  const p = (await commentPosts(actor, { accountId }, f.svc)).posts[0];
  const input = {
    accountId,
    postId: p.id,
    proof: p.proof,
    commentId: "comment1",
    message: "Thanks",
    requestId: crypto.randomUUID(),
  };
  f.svc.sample = () => true;
  await assert.rejects(replyComment(actor, input, f.svc));
  assert.equal(f.writes, 0);
  f.svc.sample = () => false;
  f.fail = true;
  await assert.rejects(replyComment(actor, input, f.svc));
  await assert.rejects(replyComment(actor, input, f.svc));
  assert.equal(f.writes, 1);
  assert.equal(f.s.runs.at(-1)?.status, "unknown");
});
test("ads validate accessible ad accounts and date ranges and restrict results to Instagram placements", async () => {
  const f = fixture(),
    accountId = f.s.accounts[0].id;
  const input = {
    accountId,
    adAccountId: "act_1",
    fromDate: "2026-11-01",
    toDate: "2026-11-30",
  };
  assert.equal(
    (await adAccounts(actor, { accountId }, f.svc)).accounts.length,
    1,
  );
  await assert.rejects(
    adReport(actor, { ...input, adAccountId: "foreign" }, f.svc),
  );
  await assert.rejects(
    adReport(actor, { ...input, toDate: "2026-11-31" }, f.svc),
  );
  const report = await adReport(actor, input, f.svc);
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].spend, "20");
  assert.equal(report.rows[0].website?.outboundClicks,9);
  assert.equal(report.rows[0].website?.landingPageViews,6);
  assert.equal(report.rows[0].website?.events.length,1);
  const path = f.paths.at(-1)!;
  assert.ok(path.includes("publisher_platform"));
  assert.ok(path.includes("outbound_clicks"));
  assert.ok(path.includes("actions"));
  assert.ok(path.includes("instagram"));
  assert.equal(f.writes, 0);
});
test("dedicated ads connections work without a posting Facebook account and reject another workspace profile", async () => {
  const f = fixture(), target = f.s.accounts[0];
  f.s.accounts = [target];
  target.adsConnection = {accountId:"3".repeat(24),profileId:process.env.ZERNIO_PROFILE_ID!,connectedAt:new Date().toISOString(),adAccountIds:["act_1"]};
  const request = f.svc.request, used:string[] = [];
  f.svc.request = (async (a, account, path, body) => {
    used.push(account.zernio!.accountId);
    return request(a, account, path, body);
  }) as EngagementServices["request"];
  await adReport(actor,{accountId:target.id,adAccountId:"act_1",fromDate:"2026-11-01",toDate:"2026-11-30"},f.svc);
  assert.ok(used.length > 0);
  assert.ok(used.every(id=>id==="3".repeat(24)));
  target.adsConnection.profileId="foreign";
  const count=used.length;
  await assert.rejects(adAccounts(actor,{accountId:target.id},f.svc));
  assert.equal(used.length,count);
  assert.equal(f.writes,0);
});

test('combined ad reports retain Instagram and Facebook rows and exclude other placements',async()=>{
 const f=fixture();const report=await adReport(actor,{accountId:f.s.accounts[0].id,adAccountId:'act_1',fromDate:'2026-11-01',toDate:'2026-11-30',placements:'all'},f.svc);
 assert.deepEqual(report.rows.map(r=>r.publisher_platform),['instagram','facebook']);assert.deepEqual(report.rows.map(r=>r.spend),['20','99']);assert.match(report.scope,/Instagram・Facebook/);const q=new URLSearchParams(f.paths.at(-1)!.split('?')[1]);assert.deepEqual(JSON.parse(q.get('filtering')!)[0].value,['instagram','facebook']);assert.equal(f.writes,0);
});
test('campaign states include ads without impressions, validate scope and paginate independently',async()=>{
 const f=fixture(),base=f.svc.request;f.svc.request=(async(a,c,path)=>{if(!path.startsWith('ads/campaigns?'))return base(a,c,path);f.paths.push(path);return {campaigns:[{platformCampaignId:'11',campaignName:'稼働中',platformAdAccountId:'act_1',status:'active',platformCampaignStatus:'ACTIVE',reviewStatus:'approved',adCount:1},{platformCampaignId:'12',campaignName:'実績なし',platformAdAccountId:'act_1',status:'paused',platformCampaignStatus:'ACTIVE',adCount:0},{platformCampaignId:'99',campaignName:'別会社',platformAdAccountId:'act_foreign',status:'active',adCount:1}],pagination:{page:1,pages:2}}}) as EngagementServices['request'];
 const input={accountId:f.s.accounts[0].id,adAccountId:'act_1'};const result=await adCampaigns(actor,input,f.svc);assert.deepEqual(result.campaigns.map(c=>c.id),['11','12']);assert.equal(result.campaigns[0].status,'active');assert.equal(result.campaigns[0].campaignStatus,'ACTIVE');assert.equal(result.campaigns[1].adCount,0);assert.equal(result.campaigns[1].status,'paused');assert.equal(result.campaigns[1].campaignStatus,'ACTIVE');assert.equal(result.nextPage,2);
 const count=f.paths.filter(p=>p.startsWith('ads/campaigns?')).length;await assert.rejects(adCampaigns(actor,{...input,adAccountId:'foreign'},f.svc),/広告アカウント/);await assert.rejects(adCampaigns(actor,{...input,page:0},f.svc),/ページ/);assert.equal(f.paths.filter(p=>p.startsWith('ads/campaigns?')).length,count);assert.equal(f.writes,0);
});

test('cached Inbox results survive reopening and store no reusable thread proofs',async()=>{
 const f=fixture(),accountId=f.s.accounts[0].id;
 const first=await commentPosts(actor,{accountId},f.svc),calls=f.paths.length;
 const reopened=await commentPosts(actor,{accountId,cached:true},f.svc);
 assert.equal(f.paths.length,calls);
 assert.deepEqual(reopened.posts,first.posts);
 const other={...actor,subject:'other-viewer',role:'viewer' as const};
 const view=await commentPosts(other,{accountId,cached:true},f.svc);
 assert.equal(view.posts[0].proof,first.posts[0].proof);
 assert.ok(!('proof' in f.s.accounts.find(a=>a.id===accountId)!.commentCache!.posts[0]));
 assert.ok(f.s.accounts.find(a=>a.id===accountId)?.commentCache?.capturedAt);
});

test('company reports reject implicit Facebook connections and provider-accessible but unbound advertising IDs',async()=>{
 const f=fixture(),target=f.s.accounts[0];delete target.adsConnection;
 await assert.rejects(adAccounts(actor,{accountId:target.id},f.svc),/広告/);
 target.adsConnection={accountId:'2'.repeat(24),profileId:process.env.ZERNIO_PROFILE_ID!,connectedAt:new Date().toISOString(),adAccountIds:[]};
 assert.deepEqual((await adAccounts(actor,{accountId:target.id},f.svc)).accounts,[]);
 const count=f.paths.length;await assert.rejects(adReport(actor,{accountId:target.id,adAccountId:'act_1',fromDate:'2026-11-01',toDate:'2026-11-30'},f.svc),/広告アカウント/);assert.equal(f.paths.slice(count).some(p=>p.startsWith('ads/insights')),false);
});

test('only company owners/operators can explicitly bind an accessible advertising account',async()=>{
 const f=fixture(),target=f.s.accounts[0];target.adsConnection!.adAccountIds=[];
 await assert.rejects(bindAdAccount({...actor,role:'viewer'},{accountId:target.id,adAccountId:'act_1',confirmOwnership:true},f.svc),/権限/);
 await assert.rejects(bindAdAccount(actor,{accountId:target.id,adAccountId:'act_1'},f.svc),/確認/);
 await assert.rejects(bindAdAccount(actor,{accountId:target.id,adAccountId:'act_99',confirmOwnership:true},f.svc),/確認/);
 const result=await bindAdAccount(actor,{accountId:target.id,adAccountId:'act_1',confirmOwnership:true},f.svc);
 assert.deepEqual(target.adsConnection!.adAccountIds,['act_1']);assert.equal(result.accounts.length,1);assert.equal(result.accounts[0].name,f.s.workspace.name);
});
