import Link from 'next/link';
import styles from './page.module.css';
export const metadata={title:'ログイン | Signal.',robots:{index:false,follow:false}};
export default async function KagimoLogin({searchParams}:{searchParams:Promise<{error?:string}>}){
 const failed=Boolean((await searchParams).error);
 return <main className="login-page">
  <Link className="brand login-brand" href="/" aria-label="Signal. ホーム"><img src="/signal-login-mark.svg" alt=""/><span>Signal<span className="login-dot">.</span></span></Link>
  <img className="login-wave" src="/signal-login-wave.svg" alt="" aria-hidden="true"/>
  <div className="login-layout">
   <section className="login-intro" aria-label="Signalについて"><h1>Today<span>.</span></h1><h2>今日やることから、はじめよう</h2><p>承認待ち、投稿の予定、伸び始めた投稿<br/>ログインすると、まず今日の一手が見えます</p></section>
   <section className="login-card" aria-labelledby="qr-login-title"><div className="login-panel">
    <span className={styles.eyebrow}>QRコードでログイン</span>
    <h2 id="qr-login-title">{failed?'ログインできませんでした':'Signalへログイン'}</h2>
    <p className={styles.description} role={failed?'alert':undefined}>{failed?'認証の確認中に問題が発生しました\nもう一度お試しください':'スマホで本人確認して、Signalを開きます'}</p>
    <div className={styles.actions}><a className="button primary" href="/api/kagimo/start">{failed?'もう一度試す':'QRコードでログイン'}</a><Link className="button" href="/">メールアドレスでログイン</Link></div>
    <p className={styles.note}>本人確認はkagimoで行います</p>
   </div></section>
  </div><footer className="login-footer"><span>© Signal.</span></footer>
 </main>;
}
