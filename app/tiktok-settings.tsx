"use client";
import { SignalLoader } from "../components/SignalLoader";
import { useEffect, useRef, useState } from "react";
import type { TikTokOptions, TikTokCreator } from "../lib/model";
export const tiktokPrivacyLabels: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "全員に公開",
  MUTUAL_FOLLOW_FRIENDS: "相互フォローのみ",
  FOLLOWER_OF_CREATOR: "フォロワーのみ",
  SELF_ONLY: "自分のみ",
};
export const tiktokCommercialLabels: Record<string, string> = {
  none: "商用コンテンツではない",
  brand_organic: "自社ブランドの紹介",
  brand_content: "タイアップ・広告",
};
export const blankTikTok: TikTokOptions = {
  privacy: "",
  commercial: "",
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  aiGenerated: false,
  previewConfirmed: false,
  consentGiven: false,
};
export default function TikTokSettings({
  accountId,
  video,
  value,
  onChange,
  onValid,
  contentKey,
  aiGenerated,
}: {
  accountId: string;
  video: boolean;
  value: TikTokOptions;
  onChange: (v: TikTokOptions) => void;
  onValid: (valid: boolean) => void;
  contentKey: string;
  aiGenerated: boolean;
}) {
  const [creator, setCreator] = useState<TikTokCreator | null>(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  const previous = useRef(contentKey);
  useEffect(() => {
    let active = true;
    fetch("/api/tiktok/creator", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId, video }),
    })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok)
          throw new Error(body.error || "TikTok設定を読み込めません。");
        return body;
      })
      .then((body) => {
        if (active) {
          setCreator(body);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [accountId, video, retry]);
  useEffect(() => {
    if (previous.current !== contentKey) {
      previous.current = contentKey;
      onChange({ ...value, previewConfirmed: false, consentGiven: false });
    }
  }, [contentKey, value, onChange]);
  const valid =
    !!creator?.privacyLevels.some((p) => p.value === value.privacy) &&
    !!creator.commercialContentTypes.some(
      (c) => c.value === value.commercial,
    ) &&
    value.previewConfirmed &&
    value.consentGiven &&
    !(value.privacy === "SELF_ONLY" && value.commercial === "brand_content");
  useEffect(() => {
    onValid(valid);
  }, [valid, onValid]);
  function change(patch: Partial<TikTokOptions>, confirmation = false) {
    onChange({
      ...value,
      ...patch,
      ...(!confirmation
        ? { previewConfirmed: false, consentGiven: false }
        : {}),
    });
  }
  return (
    <section className="tiktok-settings">
      <h3>TikTokの公開設定</h3>
      {error && (
        <p role="alert" className="alert error">
          {error}
          <button
            type="button"
            className="button small"
            onClick={() => setRetry((n) => n + 1)}
          >
            設定を再取得
          </button>
        </p>
      )}
      {!creator && !error && <SignalLoader size="section" message="公開範囲を確認しています…" />}
      {creator && (
        <>
          <p className="muted">投稿先：{creator.creator.nickname}</p>
          <div className="tiktok-core-settings"><label>
            公開範囲
            <select
              aria-label="TikTokの公開範囲"
              value={value.privacy}
              onChange={(e) => change({ privacy: e.target.value })}
            >
              <option value="">選択してください</option>
              {creator.privacyLevels.map((p) => (
                <option key={p.value} value={p.value}>
                  {tiktokPrivacyLabels[p.value] || p.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            商用コンテンツ
            <select
              aria-label="TikTokの商用コンテンツ"
              value={value.commercial}
              onChange={(e) =>
                change({
                  commercial: e.target.value as TikTokOptions["commercial"],
                })
              }
            >
              <option value="">選択してください</option>
              {creator.commercialContentTypes.map((c) => (
                <option key={c.value} value={c.value}>
                  {tiktokCommercialLabels[c.value] || c.label}
                </option>
              ))}
            </select>
          </label>
          </div>
          <p className="note">公開範囲は誰に見せるか、商用区分は自社の紹介・タイアップなどの投稿目的です</p>
          <details className="tiktok-extra-settings"><summary>コメント・共有・AI表示の設定</summary>
          {(
            [
              ["allow_comment", "allowComment", "コメントを許可する"],
              ["allow_duet", "allowDuet", "デュエットを許可する"],
              ["allow_stitch", "allowStitch", "リミックスを許可する"],
            ] as const
          ).map(([remote, key, label]) => {
            const control = creator.postingLimits.interactionSettings[remote];
            return control && (video || key === "allowComment") ? (
              <label className="checkbox-row" key={key}>
                <input
                  type="checkbox"
                  checked={value[key]}
                  disabled={!control.enabled}
                  onChange={(e) => change({ [key]: e.target.checked })}
                />
                {label}
              </label>
            ) : null;
          })}
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={value.aiGenerated || aiGenerated}
              disabled={aiGenerated}
              onChange={(e) => change({ aiGenerated: e.target.checked })}
            />
            AI生成コンテンツであることを表示する
          </label>
          {!video && (aiGenerated || value.aiGenerated) && (
            <p className="note">
              AI画像は、接続方式によってTikTokアプリでの公開・AIラベル設定が必要になる場合があります。
            </p>
          )}
          </details>
          <div className="tiktok-consents"><label className="checkbox-row">
            <input
              type="checkbox"
              checked={value.previewConfirmed}
              onChange={(e) =>
                change({ previewConfirmed: e.target.checked }, true)
              }
            />
            画像・動画と原稿を確認した
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={value.consentGiven}
              onChange={(e) => change({ consentGiven: e.target.checked }, true)}
            />
            この公開設定で投稿・予約することに同意する
          </label></div>
        </>
      )}
    </section>
  );
}
