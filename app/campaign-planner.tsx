"use client";
import { SignalLoader } from "../components/SignalLoader";
import { useState } from "react";
import type { Campaign, State } from "../lib/model";
import {
  accountPlatform,
  findAccountPlan,
  platformName,
} from "../lib/accounts";
import { contentFor } from "../lib/social-content";
import { socialUrl } from "../lib/social-routing";
import { useAIConfig } from "./ai-client";
import NextLink from "next/link";

export default function CampaignPlanner({
  state,
  accountId,
  canEdit,
  onSaved,
  selectedId,
}: {
  state: State;
  accountId: string;
  canEdit: boolean;
  onSaved: () => Promise<void>;
  selectedId?: string | null;
}) {
  const { config } = useAIConfig();
  const all = (state.workspace.strategies || []).flatMap(
    (p) => p.campaigns || [],
  );
  const empty = (): Campaign => {
    const month = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
    })
      .format(new Date())
      .slice(0, 7);
    const plan = findAccountPlan(state, month, accountId);
    return {
      id: "",
      revision: 0,
      month,
      sourceAccountId: accountId,
      title: "",
      objective: plan?.objective || "",
      audience: plan?.audience || "",
      facts: "",
      cta: plan?.cta || "",
      targets: (["instagram", "facebook", "tiktok"] as const).flatMap(
        (platform) => {
          const a =
            state.accounts.find(
              (a) =>
                a.id === accountId &&
                accountPlatform(a) === platform &&
                a.status === "connected",
            ) ||
            state.accounts.find(
              (a) =>
                accountPlatform(a) === platform && a.status === "connected",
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
    () => all.find((c) => c.id === selectedId) || empty(),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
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
          <h2>1つの企画を、各SNSへ</h2>
          <p className="muted">
            共通の目的と事実から、SNSごとに切り口を変えた下書きを作ります。
          </p>
        </div>
        <button
          className="button"
          disabled={locked}
          onClick={() => {
            if (dirty && !window.confirm("保存していない変更を破棄しますか？"))
              return;
            setDraft(empty());
            setDirty(false);
            setNotice("");
          }}
        >
          新しい企画
        </button>
      </div>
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
      <div className="campaign-layout">
        <aside className="campaign-list" aria-label="保存した企画">
          <strong>保存した企画</strong>
          {!all.length && (
            <p className="muted">まずは共通企画を保存しましょう。</p>
          )}
          {all
            .slice()
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            .map((c) => (
              <button
                key={c.id}
                className={`campaign-item ${draft.id === c.id ? "selected" : ""}`}
                disabled={busy}
                onClick={() => {
                  if (
                    dirty &&
                    !window.confirm("保存していない変更を破棄しますか？")
                  )
                    return;
                  setDraft(c);
                  setDirty(false);
                  setNotice("");
                }}
              >
                <strong>{c.title}</strong>
                <small>
                  {c.month} · 下書き{" "}
                  {state.posts.filter((p) => p.campaignId === c.id).length} /{" "}
                  {c.targets.length}
                </small>
              </button>
            ))}
        </aside>
        <div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const r = await request("", draft);
                setDraft(r.campaign);
                setDirty(false);
                await onSaved();
                setNotice(
                  "企画を保存しました。展開先ごとに下書きを作成できます。",
                );
              });
            }}
          >
            <fieldset disabled={locked} className="campaign-fields">
              <div className="form-grid">
                <label>
                  企画する月
                  <input
                    type="month"
                    value={draft.month}
                    disabled={!!draft.id || locked}
                    required
                    onChange={(e) => update({ month: e.target.value })}
                  />
                </label>
                <label>
                  企画名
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
              <strong>展開するSNS</strong>
              <p className="muted">
                Instagram：画像の見出しと構成 ／ Facebook：説明と会話 ／
                TikTok：つかみと台本
              </p>
              <div className="campaign-targets">
                {(["instagram", "facebook", "tiktok"] as const).map(
                  (platform) => {
                    const accounts = state.accounts.filter(
                      (a) =>
                        accountPlatform(a) === platform &&
                        a.status === "connected",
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
                      <div key={platform} className="campaign-target">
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
                              value={target.format}
                              onChange={(e) =>
                                setTarget(
                                  target.accountId,
                                  e.target.value as typeof target.format,
                                )
                              }
                            >
                              {contentFor(platform).formats.map((f) => (
                                <option key={f} value={f}>
                                  {contentFor(platform).formatLabels[f]}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    );
                  },
                )}
              </div>
              <button
                className="button primary"
                type="submit"
                disabled={locked || !draft.targets.length}
              >
                {busy ? <SignalLoader size="inline" /> : "企画を保存"}
              </button>
            </fieldset>
          </form>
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
                    p.campaignId === draft.id && p.accountId === t.accountId,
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
                        className="button"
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
                        className="button"
                        disabled={locked || dirty || !config?.ready}
                        onClick={() =>
                          void run(async () => {
                            await request("/expand", {
                              id: draft.id,
                              revision: draft.revision,
                              accountId: t.accountId,
                            });
                            await onSaved();
                            setNotice(
                              `${platformName(a)}向けの下書きを保存しました。`,
                            );
                          })
                        }
                      >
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
                生成ボタンを押したSNSごとに1回のAI生成を行います。既存の月間利用上限が適用されます。
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
