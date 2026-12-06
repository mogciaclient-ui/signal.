"use client";

// Signal. の読み込み表示（A案）。アプリ内のローディングはすべてこれを使う。
//
// size
//   "page"    … 画面全体（ワークスペースの読み込み、app/loading.tsx）
//   "section" … カードや表など、画面の一部の読み込み
//   "inline"  … ボタンの中や文字の横（「保存中」など）
//
// 表示のタイミング
//   ・最初の 300ms は何も出さない（一瞬だけチラッと出るのを防ぐ）
//   ・slowAfterMs（既定 8秒）を過ぎたら「時間がかかっています」＋再読み込み
//   ・error を渡したら「読み込めませんでした」＋再読み込み＋サポート

import { useEffect, useState } from "react";
import styles from "./SignalLoader.module.css";

type Size = "page" | "section" | "inline";

type Props = {
  size?: Size;
  message?: string; // 読み込み中の文言（既定は size ごと）
  slowAfterMs?: number; // 0 で「時間がかかっています」を出さない
  error?: { code?: string } | null;
  onRetry?: () => void; // 省略時はページを再読み込み
  supportHref?: string;
};

const DEFAULT_MESSAGE: Record<Size, string> = {
  page: "ワークスペースを読み込んでいます…",
  section: "読み込んでいます…",
  inline: "",
};

export function SignalLoader({
  size = "section",
  message,
  slowAfterMs = 8000,
  error = null,
  onRetry,
  supportHref = "mailto:mogcia.client@gmail.com",
}: Props) {
  const [visible, setVisible] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const show = setTimeout(() => setVisible(true), 300);
    const late =
      slowAfterMs > 0
        ? setTimeout(() => setSlow(true), slowAfterMs)
        : undefined;
    return () => {
      clearTimeout(show);
      if (late) clearTimeout(late);
    };
  }, [slowAfterMs]);

  const retry = onRetry ?? (() => window.location.reload());

  if (!visible && !error && size !== "inline") return null;

  // ボタンの中などで使う小さい版：点が走るマークだけ
  if (size === "inline") {
    return (
      <span
        className={styles.inline}
        role="status"
        aria-label={message || "読み込み中"}
      >
        {visible && <Mark running />}
      </span>
    );
  }

  const state = error ? "error" : slow ? "slow" : "loading";

  return (
    <div className={`${styles.root} ${styles[size]}`}>
      <Mark running={state === "loading"} />

      {state === "loading" && (
        <p className={styles.title} role="status">
          {message ?? DEFAULT_MESSAGE[size]}
        </p>
      )}

      {state === "slow" && (
        <div className={styles.box} role="status">
          <p className={styles.title}>読み込みに時間がかかっています</p>
          <p className={styles.body}>
            通信が混み合っているかもしれません。もう少し待つか、再読み込みしてください。
          </p>
          <button type="button" className={styles.primary} onClick={retry}>
            再読み込み
          </button>
        </div>
      )}

      {state === "error" && (
        <div className={styles.box} role="alert">
          <p className={styles.title}>
            {size === "page"
              ? "ワークスペースを読み込めませんでした"
              : "読み込めませんでした"}
          </p>
          <p className={styles.body}>
            インターネットの接続を確認して、再読み込みしてください。続くときはサポートまでご連絡ください。
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={retry}>
              再読み込み
            </button>
            <a className={styles.secondary} href={supportHref}>
              サポートに連絡
            </a>
          </div>
          {error?.code && (
            <p className={styles.code}>エラー番号：{error.code}</p>
          )}
        </div>
      )}
    </div>
  );
}

// Signal. のマーク。running のとき、オレンジの点が波形の上を往復する
function Mark({ running }: { running: boolean }) {
  return (
    <svg className={styles.mark} viewBox="2 15 63 38" aria-hidden="true">
      <path
        d="M6 36 H20 L27 20 L36 48 L42 36 H49"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {running ? (
        <circle r="4.5" className={styles.dot} />
      ) : (
        <circle cx="56" cy="36" r="4.5" className={styles.dotStill} />
      )}
    </svg>
  );
}
