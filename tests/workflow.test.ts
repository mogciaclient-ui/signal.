import test from "node:test";
import assert from "node:assert/strict";
import { seed, DEMO_WORKSPACE } from "../lib/seed";
import { Actor, AppError, upsertMetric } from "../lib/model";
import { saveDraft, transition } from "../lib/workflow";
import {setApprovalPolicy} from "../lib/workspace-policy";
import { dailyTotal, saveRate } from "../lib/analytics";
const actor = (role: Actor["role"]): Actor => ({
  subject: role,
  workspaceId: DEMO_WORKSPACE,
  role,
});
test("approval -> scheduling -> editing invalidates approval and cancels old schedule", () => {
  const s = seed();
  const p = s.posts.find((p) => p.status === "pending_approval")!;
  transition(s, actor("approver"), p.id, "approve", 1);
  assert.equal(p.status, "scheduled");
  assert.equal(p.approvedVersion, 1);
  const edited = saveDraft(
    s,
    actor("editor"),
    { ...p, caption: "変更した内容" },
    1,
  );
  assert.equal(edited.status, "draft");
  assert.equal(edited.approvedVersion, null);
  assert.equal(edited.version, 2);
  assert.equal(s.events.at(-1)?.kind, "approval_invalidated");
  assert.throws(
    () => transition(s, actor("approver"), p.id, "approve", 1),
    /更新/,
  );
});
test("viewer and editor cannot bypass server approval checks", () => {
  const s = seed();
  const p = s.posts.find((p) => p.status === "draft")!;
  assert.throws(
    () => saveDraft(s, actor("viewer"), p, p.version),
    (e: unknown) => e instanceof AppError && e.status === 403,
  );
  assert.throws(
    () => transition(s, actor("editor"), p.id, "schedule", p.version),
    /承認/,
  );
  assert.throws(
    () => transition(s, actor("editor"), s.posts[1].id, "approve", 1),
    /権限/,
  );
});
test("rejection requires a reason; past schedules cannot be approved", () => {
  const s = seed();
  const p = s.posts[1];
  assert.throws(
    () => transition(s, actor("approver"), p.id, "reject", 1, ""),
    /理由/,
  );
  transition(s, actor("approver"), p.id, "reject", 1, "画像を変更してください");
  assert.equal(p.status, "rejected");
  p.status = "pending_approval";
  p.scheduledAt = "2020-01-01T00:00:00Z";
  assert.throws(
    () => transition(s, actor("approver"), p.id, "approve", 1),
    /未来/,
  );
});
test("ambiguous publishing result cannot be edited or retried", () => {
  const s = seed();
  const p = s.posts.find((p) => p.status === "failed")!;
  p.publishRequestedAt = new Date().toISOString();
  assert.throws(
    () => transition(s, actor("editor"), p.id, "retry", 1),
    /再試行できません/,
  );
  assert.throws(() => saveDraft(s, actor("editor"), p, 1), /公開結果/);
});
test("cross-workspace media and invalid carousel are rejected", () => {
  const s = seed();
  assert.throws(
    () =>
      saveDraft(s, actor("owner"), {
        accountId: s.accounts[0].id,
        media: [
          {
            id: "x",
            path: "workspaces/another/image.jpg",
            mime: "image/jpeg",
            width: 1080,
            height: 1080,
          },
        ],
      }),
    /ワークスペース/,
  );
  const p = saveDraft(s, actor("owner"), {
    accountId: s.accounts[0].id,
    format: "carousel",
    media: [],
  });
  assert.throws(() => transition(s, actor("owner"), p.id, "submit", 1), /2枚/);
});
test("daily metric retries overwrite rather than double count; unavailable remains null", () => {
  const s = seed();
  const m = s.metrics[0];
  const count = s.metrics.length;
  upsertMetric(s, { ...m, value: 5 });
  upsertMetric(s, { ...m, value: 7 });
  assert.equal(s.metrics.length, count);
  assert.equal(s.metrics[0].value, 7);
  assert.equal(
    dailyTotal(s.metrics, m.accountId, m.key, m.measuredOn, m.measuredOn),
    7,
  );
  assert.equal(
    dailyTotal([], m.accountId, "views", "2026-01-01", "2026-12-31"),
    null,
  );
  assert.equal(saveRate([], s.posts[0].id), null);
});
test('draft theme is saved with a server-owned classification revision and preserved on unrelated edits',()=>{
 const s=seed(),p=s.posts.find(p=>p.status==='draft')!,a=actor('editor');
 const saved=saveDraft(s,a,{...p,topic:'社員の雰囲気'},p.version);
 assert.equal(saved.classification?.topic,'社員の雰囲気');assert.equal(saved.classification?.source,'manual');assert.equal(saved.classification?.revision,1);
 const next=saveDraft(s,a,{...saved,caption:'文章だけ変更'},saved.version);
 assert.deepEqual(next.classification,saved.classification);
 const changed=saveDraft(s,a,{...next,topic:'地域とのつながり'},next.version);
 assert.equal(changed.classification?.revision,2);assert.equal(changed.classification?.topic,'地域とのつながり');
 assert.throws(()=>saveDraft(s,a,{...changed,topic:'あ'.repeat(81)},changed.version));
});

test('only management can waive required approval per post; optional posts schedule directly',()=>{
 const s=seed(),base=s.posts.find(p=>p.status==='draft')!;
 const input={...base,scheduledAt:'2099-01-01T12:00:00Z',approvalRequired:false};
 assert.throws(()=>saveDraft(s,actor('editor'),input,base.version),/承認設定/);
 const direct=saveDraft(s,actor('operator'),input,base.version);
 assert.equal(direct.approvalRequired,false);
 transition(s,actor('operator'),direct.id,'schedule',direct.version);
 assert.equal(direct.status,'scheduled');
 const revised=saveDraft(s,actor('admin'),{...direct,approvalRequired:true},direct.version);
 assert.equal(revised.approvalRequired,true);
 assert.throws(()=>transition(s,actor('operator'),revised.id,'schedule',revised.version),/承認/);
 assert.throws(()=>saveDraft(s,actor('editor'),{...revised,approvalRequired:false},revised.version),/承認設定/);
});
test('caption accepts five hashtags and rejects six on save',()=>{
 const s=seed(),base=s.posts.find(p=>p.status==='draft')!;
 const post=saveDraft(s,actor('editor'),{...base,caption:'#a #b #c #d #e'},base.version);
 assert.equal(post.caption,'#a #b #c #d #e');
 assert.throws(()=>saveDraft(s,actor('editor'),{...post,caption:'#a #b #c #d #e #f'},post.version),/5個/);
});

test("company approvers can create and edit content without changing approval policy or waiving approval",()=>{
 const s=seed(),a=actor("approver"),template=s.posts.find(p=>p.status==='draft')!;
 const created=saveDraft(s,a,{accountId:template.accountId,title:'自社で作成',caption:'投稿本文',format:'image',media:[]});
 assert.equal(created.status,'draft');
 const edited=saveDraft(s,a,{...created,title:'自社で編集'},created.version);
 assert.equal(edited.title,'自社で編集');
 assert.throws(()=>setApprovalPolicy(s,a,false),/権限/);
 assert.throws(()=>saveDraft(s,a,{...edited,approvalRequired:false},edited.version),/承認設定/);
 assert.throws(()=>saveDraft(s,actor('viewer'),{...edited,title:'閲覧者から変更'},edited.version),/権限/);
});

test('reel cover saves independently of video and rejects foreign media',()=>{
 const s=seed();const a=actor('editor');const account=s.accounts[0];
 const cover={id:crypto.randomUUID(),path:`workspaces/${a.workspaceId}/${crypto.randomUUID()}.jpg`,mime:'image/jpeg',width:1080,height:1920};
 const p=saveDraft(s,a,{accountId:account.id,title:'リールの下書き',format:'video',media:[],reelCover:cover});
 assert.equal(p.reelCover?.path,cover.path);assert.equal(p.media.length,0);
 assert.throws(()=>saveDraft(s,a,{accountId:account.id,format:'video',media:[],reelCover:{...cover,path:`workspaces/${crypto.randomUUID()}/${cover.id}.jpg`}}),/サムネイル/);
 const updated=saveDraft(s,a,{...p,reelCover:undefined},p.version);assert.equal(updated.reelCover,undefined);
});
