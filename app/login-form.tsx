"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("email");
  const [remember, setRemember] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    api("public-config")
      .then(async (config) => {
        if (!active) return;
        if (config.demo || !config.firebase?.apiKey) return;
        const [{ getApps, initializeApp }, { getAuth, onAuthStateChanged }] =
          await Promise.all([import("firebase/app"), import("firebase/auth")]);
        if (!active) return;
        const app = getApps()[0] || initializeApp(config.firebase);
        unsubscribe = onAuthStateChanged(getAuth(app), async (user) => {
          unsubscribe?.();
          if (!active || !user) return;
          setBusy(true);
          try {
            await api("session", { idToken: await user.getIdToken() });
            if (active) await onSuccess();
          } catch {
            if (active)
              setError(
                "保存されたセッションを復元できませんでした改めてログインしてください",
              );
          } finally {
            if (active) setBusy(false);
          }
        });
      })
      .catch(() => {});
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [onSuccess]);
  return (
    <main className="login-page">
      <Link className="brand login-brand" href="/" aria-label="Signal. ホーム">
        <img src="/signal-login-mark.svg" alt="" />
        <span>Signal<span className="login-dot">.</span></span>
      </Link>
      <img className="login-wave" src="/signal-login-wave.svg" alt="" aria-hidden="true" />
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
            try {
              const config = await api("public-config");
              const [
                { getApps, initializeApp },
                { getAuth, signInWithEmailAndPassword, setPersistence, browserLocalPersistence, browserSessionPersistence },
              ] = await Promise.all([
                import("firebase/app"),
                import("firebase/auth"),
              ]);
              const app = getApps()[0] || initializeApp(config.firebase);
              await setPersistence(getAuth(app), remember ? browserLocalPersistence : browserSessionPersistence);
              const user = await signInWithEmailAndPassword(
                getAuth(app),
                email,
                password,
              );
              await api("session", { idToken: await user.user.getIdToken() });
              await onSuccess();
            } catch {
              setError(
                "ログインできませんでしたアカウントと接続設定をご確認ください",
              );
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
          <input
            id="password"
            placeholder="8文字以上"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <label className="login-remember"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />ログインしたままにする</label>
          {message && <p role="status" className="login-message">{message}</p>}
          {error && (
            <p role="alert" className="invalid">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? "ログイン中…" : "ログイン"}
          </button>
        </form>
        <p className="login-invitation">アカウントは招待制です招待メールのリンクから登録してください</p>
        </> : <div className="login-qr-pending">
          <h2>QRコードでログイン</h2>
          <div className="login-qr-placeholder" aria-hidden="true"><img src="/signal-mark.svg" alt="" /></div>
          <strong>準備中</strong>
          <p>QRコードでのログインは、現在準備中です<br />メールアドレスでログインしてください</p>
          <button type="button" className="button" onClick={() => setTab("email")}>メールアドレスでログイン</button>
        </div>}
        </div>
      </section>
      </div>
      <footer className="login-footer"><small>© Signal.</small></footer>
    </main>
  );
}
