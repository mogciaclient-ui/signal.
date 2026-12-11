"use client";
import Image from "next/image";

import { SignalLoader } from "../components/SignalLoader";
import { useState } from "react";
import Link from "next/link";
import { loginErrorMessage } from "../lib/login-errors";
async function api(path: string, body?: unknown) {
  const r = await fetch(
    `/api/${path}`,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
  return data;
}
export default function Login({
  onSuccess,
}: {
  onSuccess: () => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("email");
  const [message, setMessage] = useState("");
  return (
    <main className="login-page">
      <Link className="brand login-brand" href="/" aria-label="Signal. ホーム">
        <Image src="/signal-login-mark.svg" alt=""  width={42} height={28} sizes="42px"/>
        <span>Signal<span className="login-dot">.</span></span>
      </Link>
      <Image className="login-wave" src="/signal-login-wave.svg" alt="" aria-hidden="true"  width={1440} height={600} sizes="1440px"/>
      <div className="login-layout">
      <section className="login-intro" aria-label="Signalについて">
        <h1>Today<span>.</span></h1>
        <h2>今日やることから、はじめよう</h2>
        <p>承認待ち、投稿の予定、伸び始めた投稿<br />ログインすると、まず今日の一手が見えます</p>
      </section>
      <section className="login-card" aria-label="ログイン">
        <div className="login-tabs" role="tablist" aria-label="ログイン方法">
          <button type="button" role="tab" id="email-tab" aria-selected={tab === "email"} aria-controls="login-panel" onClick={() => setTab("email")}>メールアドレス</button>
          <button type="button" role="tab" id="qr-tab" aria-selected={tab === "qr"} aria-controls="login-panel" onClick={() => setTab("qr")}>QRコード</button>
        </div>
        <div className="login-panel" id="login-panel" role="tabpanel" aria-labelledby={tab === "email" ? "email-tab" : "qr-tab"}>
        {tab === "email" ? <>
        <h2>ログイン</h2>
        <p className="login-description">登録したメールアドレスでログインしてください</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            setMessage("");
            let stage: "credentials"|"session" = "credentials";
            try {
              const config = await api("public-config");
              const [
                { getApps, initializeApp },
                { getAuth, signInWithEmailAndPassword, setPersistence, inMemoryPersistence },
              ] = await Promise.all([
                import("firebase/app"),
                import("firebase/auth"),
              ]);
              const app = getApps()[0] || initializeApp(config.firebase);
              await setPersistence(getAuth(app), inMemoryPersistence);
              const user = await signInWithEmailAndPassword(
                getAuth(app),
                email,
                password,
              );
              stage = "session";
              await api("session", { idToken: await user.user.getIdToken() });
              await onSuccess();
            } catch (error) {
              setError(loginErrorMessage(error,stage));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label htmlFor="email">メールアドレス</label>
          <input
            id="email"
            placeholder="name@example.com"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <div className="login-password-label"><label htmlFor="password">パスワード</label>
          <button className="login-reset" type="button" disabled={busy} onClick={async () => {
            if (!email.trim()) { setError("メールアドレスを入力してから、再設定をお試しください"); return; }
            setBusy(true); setError(""); setMessage("");
            try {
              const config = await api("public-config");
              const [{ getApps, initializeApp }, { getAuth, sendPasswordResetEmail }] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
              const app = getApps()[0] || initializeApp(config.firebase);
              await sendPasswordResetEmail(getAuth(app), email.trim());
              setMessage("該当するアカウントがある場合、再設定メールを送信しました");
            } catch { setError("再設定メールを送信できませんでしたメールアドレスをご確認ください"); }
            finally { setBusy(false); }
          }}>パスワードを忘れた方</button></div>
          <div className="login-password-field">
          <input
            id="password"
            placeholder="8文字以上"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="button" className="login-password-toggle" aria-label={showPassword ? "パスワードを隠す" : "パスワードを表示"} aria-pressed={showPassword} aria-controls="password" onClick={() => setShowPassword((value) => !value)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {showPassword && <path d="m3 3 18 18" />}
            </svg>
          </button>
          </div>
          {message && <p role="status" className="login-message">{message}</p>}
          {error && (
            <p role="alert" className="invalid">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? <SignalLoader size="inline" /> : "ログイン"}
          </button>
        </form>
        </> : <div className="login-qr-pending">
          <div className="login-qr-symbol" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none"><g stroke="currentColor" strokeWidth="2.5"><rect x="5" y="5" width="14" height="14" rx="2"/><rect x="29" y="5" width="14" height="14" rx="2"/><rect x="5" y="29" width="14" height="14" rx="2"/></g><g fill="currentColor"><rect x="10" y="10" width="4" height="4" rx="1"/><rect x="34" y="10" width="4" height="4" rx="1"/><rect x="10" y="34" width="4" height="4" rx="1"/><rect x="25" y="25" width="6" height="6" rx="1"/><rect x="37" y="25" width="6" height="6" rx="1"/><rect x="31" y="31" width="6" height="6" rx="1"/><rect x="25" y="37" width="6" height="6" rx="1"/></g><circle cx="40" cy="40" r="3" fill="#ff8a15"/></svg></div>
          <h2>スマホでログイン</h2>
          <p>QRコードを読み取って本人確認<br />完了すると、このPCでSignalが開きます</p>
          <form action="/api/kagimo/start" method="get" className="auth-start-form"><button type="submit" className="button primary">QRコードを表示 <span aria-hidden="true">→</span></button></form>
          <small className="login-qr-provider">本人確認はkagimoで行います</small>
        </div>}
        </div>
      </section>
      </div>
      <footer className="login-footer"><small>© Signal.</small></footer>
    </main>
  );
}
