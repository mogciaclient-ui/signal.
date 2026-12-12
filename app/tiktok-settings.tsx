"use client";
import { SignalLoader } from "../components/SignalLoader";
import { useEffect, useId, useRef, useState } from "react";
import type { TikTokOptions, TikTokCreator } from "../lib/model";
export const tiktokPrivacyLabels: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "全員に公開",
  MUTUAL_FOLLOW_FRIENDS: "相互フォローのみ",
  FOLLOWER_OF_CREATOR: "フォロワーのみ",
  SELF_ONLY: "自分のみ",
};
export const tiktokCommercialLabels: Record<string, string> = {
  none: "宣伝・PRを含まない",
  brand_organic: "自社・自分のブランドの宣伝",
  brand_content: "他社とのタイアップ・PR",
};
function SettingHelp({ label, children }: { label: string; children: string }) {
  const id = useId();
  return <span className="tiktok-setting-help"><button type="button" aria-label={`${label}の説明`} aria-describedby={id} onClick={e => { e.preventDefault(); e.stopPropagation(); }}><span aria-hidden="true">!</span></button><span id={id} role="tooltip">{children}</span></span>;
}
const interactionHelp: Record<string, string> = {
  allowComment: "この投稿に、ほかの人がコメントできるようにします",
  allowDuet: "ほかの人が、この動画と自分の動画を並べた「デュエット」を作れるようにします",
  allowStitch: "ほかの人が、この動画の一部を使って自分の動画につなげられるようにします",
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
    <section className="tiktok-settings" aria-label="TikTokの公開設定">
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
          <div className="tiktok-core-settings"><label>
            <span className="tiktok-setting-label">公開範囲<SettingHelp label="公開範囲">この投稿を誰が見られるかを選びます。接続したアカウントで利用できる範囲だけが表示されます</SettingHelp></span>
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
            <span className="tiktok-setting-label">商用コンテンツ<SettingHelp label="商用コンテンツ">会社・商品・サービスの宣伝やPRを含むかの設定です。自社の宣伝は「自社・自分のブランドの宣伝」、他社から報酬や商品提供などを受けたPRは「他社とのタイアップ・PR」を選びます。広告の配信や課金を始める設定ではありません</SettingHelp></span>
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
                <span className="tiktok-setting-label">{label}<SettingHelp label={label}>{interactionHelp[key]}</SettingHelp></span>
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
            <span className="tiktok-setting-label">AI生成コンテンツであることを表示する<SettingHelp label="AI生成コンテンツ">AIで生成・大きく加工した画像、映像、音声を含む投稿に、AI生成の表示を付ける設定です。AIで文章を整えただけの場合とは区別します</SettingHelp></span>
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
            <span className="tiktok-setting-label">画像・動画と原稿を確認した<SettingHelp label="内容の確認">プレビューで画像・動画と文章を確認してからチェックしてください。内容を変更した場合は、もう一度確認が必要です</SettingHelp></span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={value.consentGiven}
              onChange={(e) => change({ consentGiven: e.target.checked }, true)}
            />
            <span className="tiktok-setting-label">この公開設定で投稿・予約することに同意する<SettingHelp label="投稿・予約への同意">選んだ公開範囲やPR区分で、TikTokに投稿・予約することを確認するチェックです。チェックするだけでは投稿されません</SettingHelp></span>
          </label></div>
        </>
      )}
    </section>
  );
}
