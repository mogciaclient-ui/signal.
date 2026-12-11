import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { importZernioAccounts } from "../lib/zernio";
import {
  commentPosts,
  commentThread,
  replyComment,
  adAccounts,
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
  target.adsConnection = {accountId:"3".repeat(24),profileId:process.env.ZERNIO_PROFILE_ID!,connectedAt:new Date().toISOString()};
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
