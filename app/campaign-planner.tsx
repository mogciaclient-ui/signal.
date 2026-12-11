"use client";
import {AIRobotIcon} from "../components/AIRobotIcon";
import DesignPicker from "./design-picker";
import RoughVisual from "./rough-visual";
import {defaultDesign} from "../lib/brand-design";
import {prepareImage} from "./image-upload";
import {relatedPost} from "../lib/editorial-plan";
import {roughNeedsRevision} from "../lib/review-flow";
import { plannedBrief } from "../lib/planned-brief";
import { SignalLoader } from "../components/SignalLoader";
import {useRouter} from "next/navigation";
import {notify,useToastMessage} from "./toast";
import AIRemaining from "./ai-remaining";
import { useEffect,useState } from "react";
import type { Campaign, State, Post } from "../lib/model";
import {
  accountPlatform,
  findAccountPlan,
  platformName,
} from "../lib/accounts";
import { contentFor } from "../lib/social-content";
import { socialUrl } from "../lib/social-routing";
import { aiApi, useAIConfig } from "./ai-client";
import NextLink from "next/link";

export default function CampaignPlanner({
  onDirtyChange,
  state,
  accountId,
  canEdit,
  onSaved,
  selectedId,
  planMonth,
  planSlotId,
}: {
  onDirtyChange?:(dirty:boolean)=>void;
  state: State;
  accountId: string;
  canEdit: boolean;
  onSaved: () => Promise<void>;
  selectedId?: string | null;
  planMonth?: string | null;
  planSlotId?: string | null;
}) {
  const router=useRouter();
  const { config } = useAIConfig();
  const all = (state.workspace.strategies || []).flatMap(
    (p) => p.campaigns || [],
  ).filter(c=>c.sourceAccountId===accountId||c.targets.some(t=>t.accountId===accountId));
  const empty = (): Campaign => {
    const month = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
    })
      .format(new Date())
      .slice(0, 7);
    const plan = findAccountPlan(state, month, accountId);
    const profile=state.workspace.profile;
    return {
      id: "",
      revision: 0,
      month,
      sourceAccountId: accountId,
      title: "",
      profileSnapshot:profile,
      design:defaultDesign(profile?.colors),
      tone:plan?.voice?.tone || "",
      objective: plan?.objective || "",
      audience: plan?.audience || "",
      facts: profile?.services || "",
      cta: plan?.voice?.cta || plan?.cta || "",
      targets: (["instagram", "facebook", "tiktok"] as const).flatMap(
        (platform) => {
          const a =
            state.accounts.find(
              (a) =>
                a.id === accountId &&
                accountPlatform(a) === platform &&
                a.status === "connected" && !a.replacedBy,
            ) ||
            state.accounts.find(
              (a) =>
                accountPlatform(a) === platform && a.status === "connected" && !a.replacedBy,
            );
          return a
            ? [
                {
                  accountId: a.id,
                  format:
                    platform === "tiktok"
                      ? ("video" as const)
                      : ("image" as const),
                },
              ]
            : [];
        },
      ),
      updatedAt: "",
    };
  };
  const [draft, setDraft] = useState<Campaign>(
    () => all.find((c) => c.id === selectedId) || (planMonth && planSlotId ? all.find(c=>c.sourceAccountId===accountId&&c.planRef?.month===planMonth&&c.planRef.slotId===planSlotId) || {...empty(),...plannedBrief(state,accountId,planMonth,planSlotId)} : empty()),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useToastMessage();
  const [dirty, setDirty] = useState(false);
  useEffect(()=>{onDirtyChange?.(dirty||busy)},[dirty,busy,onDirtyChange]);
  useEffect(()=>()=>onDirtyChange?.(false),[onDirtyChange]);
  const [reviewMessage, setReviewMessage] = useState("");
  const [createdPost,setCreatedPost]=useState<Post>();
  const sourcePlan=findAccountPlan(state,draft.month,accountId);
  const availableSlots=(sourcePlan?.slots||[]).filter(slot=>!slot.sourcePostId&&slot.basis!=="published"&&relatedPost(state.posts,draft.month,slot,state.workspace.strategies||[])?.status!=="published");
  const [outlineCandidate, setOutlineCandidate] = useState<{text:string;source:string}>();
  const roughSource = JSON.stringify({title:draft.title,objective:draft.objective,audience:draft.audience,facts:draft.facts,cta:draft.cta,tone:draft.tone,avoid:draft.profileSnapshot?.avoid});
  const canReview = ["owner","approver","admin"].includes((state as State & {role?:string}).role || "");
  const directionLabels = {draft:"作成中",pending:"お客さんの確認待ち",approved:"方向性OK",changes_requested:"修正依頼あり"};
  async function direction(action:string) {
    await run(async()=>{
      const result=await request("/direction",{id:draft.id,revision:draft.revision,action,message:reviewMessage});
      setDraft(result.campaign);setReviewMessage("");await onSaved();
      setNotice(action==="submit"?"ラフの確認を依頼しました":action==="approve"?"方向性を確認しました。制作に進めます":"修正を依頼しました");
    });
  }
  const resubmitting=roughNeedsRevision(draft);
  const locked = busy || !canEdit;
  function update(patch: Partial<Campaign>) {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  }
  async function request(path: string, body: unknown) {
    const r = await fetch(`/api/campaigns${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await r.json();
    if (!r.ok) throw new Error(json.error || "企画を保存できませんでした。");
    return json;
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel campaign-panel">
      <div className="campaign-heading">
        <div>
          <h2>制作ラフ</h2>
          <p className="muted">
            参考画像とデザインで見え方を確認してから、制作に進みます
          </p>
        </div>
        <button
          className="button"
          disabled={locked}
          onClick={() => {
            if (dirty && !window.confirm("保存していない変更を破棄しますか？"))
              return;
            setOutlineCandidate(undefined);
            setReviewMessage("");
            setDraft(empty());
            setCreatedPost(undefined);
            setDirty(false);
            setNotice("");
          }}
        >
          新しいラフ
        </button>
      </div>
      {draft.planRef && <p className="note">{draft.planRef.month}の投稿計画から、目的・相手・トーン・制作メモを引き継いでいます <NextLink href={socialUrl(accountPlatform(state.accounts.find(a=>a.id===accountId)),`/strategy?month=${draft.planRef.month}`,accountId)}>投稿計画に戻る</NextLink></p>}
      <div className="profile-reference"><p className="note">{draft.profileSnapshot ? `${draft.profileSnapshot.name}の共通情報を参照します` : "共通プロフィールを保存すると、会社・サービスの事実を参照できます"}</p><NextLink href={socialUrl(accountPlatform(state.accounts.find(a=>a.id===accountId)),"/settings/profile",accountId)} className="text-link">共通プロフィールを確認</NextLink>{state.workspace.profile && draft.profileSnapshot?.revision!==state.workspace.profile.revision && <button type="button" className="button small" disabled={locked} onClick={()=>{const profile=state.workspace.profile!;if(window.confirm("会社・サービスの事実を取り込みます。目的・相手・トーンは保持します。保存後は方向性の再確認が必要です"))update({profileSnapshot:profile,facts:[profile.services,profile.strengthsDetail].filter(Boolean).join("\n").slice(0,1000)})}}>最新版を取り込む</button>}</div>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="note" role="status">
          {notice}
        </p>
      )}
      {createdPost&&createdPost.campaignId===draft.id&&<div className="created-draft-notice" role="status"><b>下書きを作成しました</b><NextLink className="button primary" href={socialUrl(accountPlatform(state.accounts.find(a=>a.id===createdPost.accountId)),`/studio/new?edit=${createdPost.id}`,createdPost.accountId)}>作成した下書きを開く →</NextLink></div>}
      {all.length>0&&<label className="saved-rough-select">保存したラフを選ぶ<select value={draft.id||""} onChange={e=>{if(dirty&&!window.confirm("未保存の変更を破棄して切り替えますか？"))return;const c=all.find(c=>c.id===e.target.value);{setDraft(c||empty());setDirty(false);setNotice("");setCreatedPost(undefined);setOutlineCandidate(undefined);setReviewMessage("")}}}><option value="">新しいラフ</option>{all.slice().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(c=><option key={c.id} value={c.id}>{c.month} · {c.title}</option>)}</select></label>}
      <div className="campaign-layout campaign-layout-empty">

        <div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.id && !dirty) return;
              void run(async () => {
                const r = await request("", {...draft,referenceImage:draft.referenceImage||null});
                setDraft(r.campaign);
                setDirty(false);
                await onSaved();
                setNotice(
                  "ラフを保存しました。トーンと構成を確認して、方向性の確認を依頼してください",
                );
              });
            }}
          >
            <fieldset disabled={locked} className="campaign-fields">
              <label>今月の投稿案から選ぶ<select value={draft.planRef?.slotId||""} disabled={locked||!!draft.id} onChange={e=>{const inherited=plannedBrief(state,accountId,draft.month,e.target.value);if(inherited)update(inherited);else update({planRef:undefined})}}><option value="">投稿案を選ぶ（選ばずに作成もできます）</option>{availableSlots.map(slot=><option key={slot.id} value={slot.id}>{slot.date.slice(5)} · {slot.title}</option>)}</select></label>
              <div className="form-grid">
                <label>
                  企画する月
                  <input
                    type="month"
                    value={draft.month}
                    disabled={!!draft.id || !!draft.planRef || locked}
                    required
                    onChange={(e) => update({ month: e.target.value })}
                  />
                </label>
                <label>
                  投稿案のタイトル
                  <input
                    value={draft.title}
                    maxLength={100}
                    required
                    placeholder="例：冬の新メニューを知ってもらう"
                    onChange={(e) => update({ title: e.target.value })}
                  />
                </label>
              </div>
              <label>
                目的
                <input
                  value={draft.objective}
                  maxLength={200}
                  required
                  onChange={(e) => update({ objective: e.target.value })}
                />
              </label>
              <label>
                届けたい相手
                <input
                  value={draft.audience}
                  maxLength={300}
                  required
                  onChange={(e) => update({ audience: e.target.value })}
                />
              </label>
              <label>
                必ず伝えたい事実・条件
                <textarea
                  value={draft.facts}
                  maxLength={1000}
                  required
                  placeholder="商品・サービスの特徴、決定済みの価格・期間など。確認できた情報だけ記入。"
                  onChange={(e) => update({ facts: e.target.value })}
                />
              </label>
              <label>
                見た人にしてほしいこと
                <input
                  value={draft.cta}
                  maxLength={200}
                  onChange={(e) => update({ cta: e.target.value })}
                />
              </label>
              <label>トーン・見せ方<input value={draft.tone || ""} maxLength={500} placeholder="例：親しみやすく、落ち着いた色合い。写真を中心に" onChange={e=>update({tone:e.target.value})}/></label>
              <label>構成・撮影する内容<textarea value={draft.outline || ""} maxLength={1500} placeholder="例：悩みを提示 → 実演3カット → まとめ。必要な写真・映像も記入" onChange={e=>update({outline:e.target.value})}/></label>
              <button type="button" className="button primary" disabled={locked || !config?.ready || !draft.title.trim() || !draft.facts.trim()} onClick={()=>void run(async()=>{
                const response=await aiApi("generate",{operation:"draft",accountId:draft.sourceAccountId,month:draft.month,format:draft.targets.find(t=>t.accountId===draft.sourceAccountId)?.format || "image",text:roughSource,instruction:"制作前に確認するラフです。提供された事実だけを使い、目的・相手・トーンを踏まえて見出しと流れ、必要な素材を提案。構成は1200字以内。未提供の価格・日付・成果を補わない。"});
                const proposal=response.result.draft;
                const text=proposal.videoScript || proposal.slides.map((slide:{headline:string;body:string;imagePrompt:string},i:number)=>`${i+1}. ${slide.headline}\n${slide.body}\n素材：${slide.imagePrompt}`).join("\n\n");
                setOutlineCandidate({text,source:roughSource});
              })}><AIRobotIcon/>AIで構成案を考える</button><AIRemaining/>
              {outlineCandidate && <div className="ai-output"><h3>構成の提案</h3><p className="caption-text">{outlineCandidate.text}</p><button type="button" className="button" disabled={locked || outlineCandidate.source!==roughSource || outlineCandidate.text.length>1500} onClick={()=>{update({outline:outlineCandidate.text});setOutlineCandidate(undefined)}}>ラフに反映</button>{outlineCandidate.source!==roughSource&&<p className="note">内容が変わったため、もう一度提案してください</p>}{outlineCandidate.text.length>1500&&<p className="note">1500文字以内にまとめてから構成欄へ入力してください</p>}</div>}

              <strong>制作するSNS</strong>

              <div className={`rough-design-layout ${draft.id?"saved-design":""}`}><div><label className="reference-upload">参考画像<input type="file" accept="image/jpeg,image/png" disabled={locked} onChange={e=>{const input=e.currentTarget,file=input.files?.[0];if(!file)return;void run(async()=>{const form=new FormData();form.set("file",await prepareImage(file,true));form.set("placement","story");form.set("accountId",accountId);const response=await fetch("/api/upload",{method:"POST",body:form}),image=await response.json();if(!response.ok)throw Error(image.error);update({referenceImage:image});input.value=""})}}/></label>{draft.referenceImage&&<button type="button" className="button small" disabled={locked} onClick={()=>update({referenceImage:undefined})}>参考画像を外す</button>}<DesignPicker value={draft.design||defaultDesign(draft.profileSnapshot?.colors)} disabled={locked} onChange={design=>update({design})}/></div>{!draft.id&&<RoughVisual draft={draft}/>}</div>
              <div className="campaign-targets">
                {(["instagram", "facebook", "tiktok"] as const).filter(platform => state.accounts.some(a => !a.replacedBy && a.status === "connected" && accountPlatform(a) === platform)).map(
                  (platform) => {
                    const accounts = state.accounts.filter(
                      (a) =>
                        accountPlatform(a) === platform &&
                        a.status === "connected" && !a.replacedBy,
                    );
                    const target = draft.targets.find((t) =>
                      accounts.some((a) => a.id === t.accountId),
                    );
                    const setTarget = (
                      account: string,
                      format = target?.format ||
                        (platform === "tiktok" ? "video" : "image"),
                    ) =>
                      update({
                        targets: [
                          ...draft.targets.filter(
                            (t) =>
                              !state.accounts.some(
                                (a) =>
                                  a.id === t.accountId &&
                                  accountPlatform(a) === platform,
                              ),
                          ),
                          ...(account ? [{ accountId: account, format }] : []),
                        ],
                      });
                    return (
                      <details key={platform} className="campaign-target" open={platform===accountPlatform(state.accounts.find(a=>a.id===accountId))?true:undefined}><summary>{platform===accountPlatform(state.accounts.find(a=>a.id===accountId))?"このSNSで作る":"他のSNSでも作る · "+platform}</summary>
                        <label>
                          {platform === "instagram"
                            ? "Instagram"
                            : platform === "facebook"
                              ? "Facebook"
                              : "TikTok"}
                          <select
                            value={target?.accountId || ""}
                            onChange={(e) => setTarget(e.target.value)}
                          >
                            <option value="">
                              {accounts.length ? "作成しない" : "未接続"}
                            </option>
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {platformName(a)} · {a.username}
                              </option>
                            ))}
                          </select>
                        </label>
                        {target && (
                          <label>
                            投稿形式
                            <select
                              value={target.format === "carousel" ? "image" : target.format}
                              onChange={(e) =>
                                setTarget(
                                  target.accountId,
                                  e.target.value as typeof target.format,
                                )
                              }
                            >
                              {contentFor(platform).formats.filter(f=>f!=="carousel").map((f) => (
                                <option key={f} value={f}>
                                  {contentFor(platform).formatLabels[f]}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </details>
                    );
                  },
                )}
              </div>
              <button
                className="button primary"
                type="submit"
                disabled={locked || !draft.targets.length || (!!draft.id && !dirty)}
              >
                {busy ? <SignalLoader size="inline" /> : "ラフを保存"}
              </button>
            </fieldset>
          </form>
          {draft.id && <section className="direction-review"><RoughVisual draft={draft}/>
            <h3>{directionLabels[draft.direction?.status || "draft"]}</h3>
            {draft.direction?.message && <p className="caption-text">{draft.direction.message}</p>}
            {dirty && <p className="note">変更を保存すると「方向性OK」は解除され、再確認が必要になります</p>}
            {canEdit && !["pending","approved"].includes(draft.direction?.status || "") && <>
              {resubmitting && <label>修正した内容<textarea maxLength={1000} value={reviewMessage} onChange={e=>setReviewMessage(e.target.value)} placeholder="依頼された点にどう対応したかを記入"/></label>}
              <button type="button" className="button" disabled={busy || dirty || !draft.referenceImage || (resubmitting&&!reviewMessage.trim())} onClick={()=>void direction("submit")}>{resubmitting?"修正内容を添えて再提出":"お客さんに方向性を確認"}</button>
            </>}

            {canReview && draft.direction?.status === "pending" && <>
              <label>修正内容・確認メモ<textarea maxLength={1000} value={reviewMessage} onChange={e=>setReviewMessage(e.target.value)}/></label>
              <div className="direction-actions"><button type="button" className="button" disabled={busy || !reviewMessage.trim() || dirty} onClick={()=>void direction("request_changes")}>修正を依頼</button><button type="button" className="button primary" disabled={busy || dirty || !draft.referenceImage} onClick={()=>void direction("approve")}>方向性OK・制作へ</button></div>
            </>}
            {!!draft.directionHistory?.length && <details className="review-history"><summary>確認・修正の履歴</summary>{draft.directionHistory.map((entry,i)=><div className="review-history-item" key={`${entry.revision}-${i}`}><b>{entry.status==="pending"?"確認を依頼":entry.status==="approved"?"方向性OK":"修正依頼"}</b><small>第{entry.revision}版 · {new Date(entry.at).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"})}</small>{entry.message&&<p className="caption-text">{entry.message}</p>}</div>)}</details>}
            {!draft.referenceImage&&<p className="note">確認依頼の前に、参考画像を追加してください</p>}
            <p className="note">方向性の確認は、投稿公開の承認とは別です</p>
          </section>}
          {draft.id && (
            <div className="campaign-children">
              <h3>SNS別の下書き</h3>
              <p className="muted">
                作成時に各アカウントのStrategyも参照します。画像・動画は、下書きを開いて追加してください。
              </p>
              {dirty && (
                <p className="note">
                  変更を保存すると下書きを作成できます。作成済みの下書きはそのまま残ります。
                </p>
              )}
              {draft.targets.map((t) => {
                const a = state.accounts.find((a) => a.id === t.accountId);
                if (!a) return null;
                const post = state.posts.find(
                  (p) =>
                    !p.deletedAt && p.campaignId === draft.id && p.accountId === t.accountId,
                );
                return (
                  <div className="campaign-child" key={t.accountId}>
                    <div>
                      <strong>{platformName(a)}</strong>
                      <p className="muted">
                        {a.username} ·{" "}
                        {contentFor(accountPlatform(a)).formatLabels[t.format]}
                      </p>
                    </div>
                    {post ? (
                      <NextLink
                        className="button primary"
                        href={socialUrl(
                          accountPlatform(a),
                          post.status === "published" ||
                            post.status === "publishing"
                            ? "/studio/posts"
                            : `/studio/new?edit=${post.id}`,
                          a.id,
                        )}
                      >
                        {" "}
                        {post.status === "draft"
                          ? "下書きを編集"
                          : "投稿を確認"}
                      </NextLink>
                    ) : (
                      <button
                        className="button primary"
                        disabled={locked || dirty || !config?.ready || draft.direction?.status !== "approved" || draft.direction.approvedRevision !== draft.revision}
                        onClick={() =>
                          void run(async () => {
                            const result=await request("/expand", {
                              id: draft.id,
                              revision: draft.revision,
                              accountId: t.accountId,
                            });
                            setCreatedPost(result.post);
                            notify("下書きを作成しました");
                            await onSaved();
                            setNotice(
                              `${platformName(a)}向けの下書きを保存しました。`,
                            );
                            router.push(socialUrl(accountPlatform(a),`/studio/new?edit=${result.post.id}`,a.id));
                          })
                        }
                      ><AIRobotIcon/>
                        {busy ? <SignalLoader size="inline" /> : "AIで下書きを作成"}
                      </button>
                    )}
                  </div>
                );
              })}
              {!config?.ready && (
                <p className="note">
                  AI接続の設定が必要です。企画の保存は利用できます。
                </p>
              )}
              <p className="muted">
                生成ボタンを押したSNSごとに1回のAI生成を行います。
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
