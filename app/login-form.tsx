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
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    api("public-config")
      .then(async (config) => {
        if (!active) return;
        setDemo(config.demo === true);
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
                "保存されたセッションを復元できませんでした。改めてログインしてください。",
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
      <Link className="brand" href="/">
        <img src="/signal-mark.svg" alt="" />
        Signal.
      </Link>
      <section className="login-card">
        <span className="eyebrow-label">WELCOME BACK</span>
        <h1>運用の、その先へ。</h1>
        <p>Signal. ワークスペースにログイン</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const config = await api("public-config");
              const [
                { getApps, initializeApp },
                { getAuth, signInWithEmailAndPassword },
              ] = await Promise.all([
                import("firebase/app"),
                import("firebase/auth"),
              ]);
              const app = getApps()[0] || initializeApp(config.firebase);
              const user = await signInWithEmailAndPassword(
                getAuth(app),
                email,
                password,
              );
              await api("session", { idToken: await user.user.getIdToken() });
              await onSuccess();
            } catch {
              setError(
                "ログインできませんでした。アカウントと接続設定をご確認ください。",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label htmlFor="email">メールアドレス</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <label htmlFor="password">パスワード</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && (
            <p role="alert" className="invalid">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? "ログイン中…" : "ログイン"}
          </button>
        </form>
        {demo && (
          <Link className="button" href="/dashboard">
            プレビューを開く
          </Link>
        )}
        <p className="note">利用するワークスペースへの招待が必要です。</p>
      </section>
    </main>
  );
}
