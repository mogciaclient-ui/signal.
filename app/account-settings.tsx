"use client";
import { contentFor } from "../lib/social-content";
import Link from "./social-link";
import type { Account } from "../lib/model";
import {
  accountPlatform,
  directInstagram,
  publishingAvailable,
  platformName,
} from "../lib/accounts";
export default function AccountSettings({
  account,
  accounts,
  demo,
  owner,
  busy,
  zernioReady,
  onImport,
  onSync,
  onDisconnect,
}: {
  account?: Account;
  accounts: Account[];
  demo: boolean;
  owner: boolean;
  busy: boolean;
  zernioReady: boolean;
  onImport: () => void;
  onSync: () => void;
  onDisconnect: () => void;
}) {
  const name = platformName(account),
    native = directInstagram(account),
    supported = publishingAvailable(account),
    platform = accountPlatform(account),
    engagement = platform === "instagram" && !!account?.zernio && zernioReady;
  return (
    <section className="panel">
      <div className="section-title">
        <h2>SNSの接続</h2>
        <span className="eyebrow-label">CONNECTED ACCOUNTS</span>
      </div>
      <div className="settings-grid">
        <div className="account-card">
          <div className="section-title">
            <div className="social-name">
              <span className="social-icon">
                {platform === "facebook"
                  ? "FB"
                  : platform === "tiktok"
                    ? "TT"
                    : "IG"}
              </span>
              <div>
                <h3>{name}</h3>
                <p>
                  {account
                    ? `${platform === "facebook" ? "" : "@"}${account.username}`
                    : "未接続"}
                </p>
              </div>
            </div>
            <span
              className={`badge ${account?.status === "connected" ? "published" : "draft"}`}
            >
              {account?.status === "connected" ? "接続中" : "未接続"}
            </span>
          </div>
          <div className="connection-facts">
            <div>
              <small>連携先</small>
              <b>{!account ? "未接続" : native ? "Meta" : "Zernio"}</b>
            </div>
            <div>
              <small>最終同期</small>
              <b>
                {account?.lastSyncedAt
                  ? new Date(account.lastSyncedAt).toLocaleString("ja-JP", {
                      timeZone: "Asia/Tokyo",
                    })
                  : "未取得"}
              </b>
            </div>
            {native && (
              <div>
                <small>Facebookページ</small>
                <b>{account?.pageName || "—"}</b>
              </div>
            )}
          </div>
          <p className="note">{contentFor(platform).focus}</p>
          <h3 className="divider-heading">使える機能</h3>
          {[
            "計画・AI原稿・下書き保存",
            platform === "tiktok"
              ? "動画・写真の投稿・予約"
              : platform === "facebook"
                ? "画像・動画の投稿・予約"
                : "フィード・カルーセルの投稿・予約",
            platform === "tiktok"
              ? "再生・いいね・コメント・シェア"
              : platform === "facebook"
                ? "リーチ・反応・シェアの分析"
                : "リーチ・保存・シェアの分析",
            "コメントの確認・返信",
            "広告の成果レポート",
          ].map((label, i) => (
            <div className="capability" key={label}>
              <span>{label}</span>
              <span
                className={`badge ${i === 0 || (supported && i < 3) || (engagement && i >= 3) ? "published" : "draft"}`}
              >
                {i === 0
                  ? "利用中"
                  : (supported && i < 3) || (engagement && i >= 3)
                    ? "利用中"
                    : "連携準備中"}
              </span>
            </div>
          ))}
          {engagement && (
            <div className="settings-actions">
              <Link className="button" href="/inbox">
                コメントを確認
              </Link>
              <Link className="button" href="/insight/ads">
                広告の成果を見る
              </Link>
            </div>
          )}
          {!supported && (
            <p className="note">
              接続済みアカウントの切り替えと、計画・制作・下書き保存が利用できます。
              {name}の実投稿と分析データの同期は連携準備中です。
            </p>
          )}
          {owner && supported && (
            <div className="settings-actions">
              {native &&
                (demo ? (
                  <button type="button" className="button primary" disabled>
                    サンプル環境では再接続しません
                  </button>
                ) : (
                  <form action="/api/oauth/start" method="get">
                    <button type="submit" className="button primary">
                      FacebookでInstagramを再接続
                    </button>
                  </form>
                ))}
              <button className="button" disabled={busy} onClick={onSync}>
                データを同期
              </button>
              {native && (
                <button
                  className="button"
                  disabled={busy}
                  onClick={onDisconnect}
                >
                  接続を解除
                </button>
              )}
            </div>
          )}
        </div>
        <div className="settings-side">
          <div className="coming-card">
            <h3>接続したSNS</h3>
            <p>左上の切り替えから、各SNSの計画・投稿・分析へ移動できます。</p>
            <ul className="connected-social-list">
              {accounts.map((a) => (
                <li key={a.id}>
                  <b>{platformName(a)}</b>
                  <span>{a.username}</span>
                </li>
              ))}
            </ul>
            {owner && zernioReady && (
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={onImport}
              >
                {busy ? "接続を確認中…" : "Zernioの接続を反映"}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
