"use client";
import {confirmAction} from "./confirm-action";
import Image from "next/image";

import { useState,useEffect,useRef } from "react";
import type { Account } from "../lib/model";
import { accountPlatform, directInstagram, platformNames, type SocialPlatform } from "../lib/accounts";
import {platformLimitKeys} from "../lib/account-capacity";
type InstagramMethod = "instagram_login" | "facebook_login";
function time(value?: string|null, empty = "未確認") { return value ? new Date(value).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"}) : empty; }
export default function AccountSettings({ checking=false,startAdding=false, accounts, workspaceName, selectedPlatform, demo, canConnect, busy, zernioReady, onImport, onSync, onVerify, onConnect, limits,limitError }: {
  checking?:boolean;startAdding?:boolean;limits?:Record<string,number|null>;limitError?:string;accounts:Account[]; workspaceName:string; selectedPlatform:SocialPlatform; demo:boolean; canConnect:boolean; busy:boolean; zernioReady:boolean;
  onImport:()=>void; onSync:(id:string)=>void; onVerify:(id:string)=>void;
  onConnect:(platform:SocialPlatform,method?:InstagramMethod,accountId?:string,replace?:boolean)=>void;
}) {
  const verified=useRef(new Set<string>());
  useEffect(()=>{if(!canConnect||busy||demo||typeof window!=="undefined"&&["localhost","127.0.0.1"].includes(window.location.hostname))return;const target=accounts.find(a=>!a.replacedBy&&accountPlatform(a)===selectedPlatform&&a.status==="connected"&&!verified.current.has(a.id));if(!target)return;const timer=setTimeout(()=>{verified.current.add(target.id);onVerify(target.id)},100);return()=>clearTimeout(timer)},[accounts,selectedPlatform,demo,onVerify,canConnect,busy]);
  const [adding,setAdding]=useState<SocialPlatform|null>(startAdding?selectedPlatform:null);
  const [replaceId,setReplaceId]=useState<string|undefined>();
  const usage=accounts.filter(a=>!a.replacedBy),used=usage.filter(a=>accountPlatform(a)===selectedPlatform).length,limit=limits?.[platformLimitKeys[selectedPlatform]],total=limits?.sns_accounts;
  const full=(limit!==undefined&&limit!==null&&used>=limit)||(total!==undefined&&total!==null&&usage.length>=total);
  const [viewedAt]=useState(()=>Date.now());
  return <section className="panel workspace-connections">
    <div className="section-title"><div><h2>{platformNames[selectedPlatform]}アカウント</h2><p className="muted">「{workspaceName}」の{platformNames[selectedPlatform]}の接続状況を管理します</p></div>
      {canConnect && <button className="button small" disabled={busy||demo||!zernioReady} onClick={onImport}>接続一覧を更新</button>}
    </div>
    {(busy||checking)&&<p role="status" className="note">接続を確認しています…</p>}
    {limitError&&<p role="alert" className="note">{limitError}</p>}
    {demo && <p className="note">サンプル環境では実際のSNS認証・接続確認は行いません</p>}
    {[selectedPlatform].map(platform=>{
      const group=accounts.filter(a=>accountPlatform(a)===platform && !a.replacedBy);
      return <section className="settings-social-section" key={platform} aria-label={`${platformNames[platform]}の接続`}>
        <header><div className="settings-social-name"><span className={`social-logo social-logo-${platform}`}><Image src={`/social/${platform}.png`} alt="" width={32} height={32}  sizes="32px"/></span><h3>{platformNames[platform]}</h3></div>
          {canConnect && <button className="button small" disabled={busy||full} aria-expanded={adding===platform&&!replaceId} onClick={()=>{setReplaceId(undefined);setAdding(adding===platform&&!replaceId?null:platform)}}>{adding===platform&&!replaceId?"閉じる":group.length?"アカウントを追加":"接続する"}</button>}
        </header>
        <p className="note">{limit===undefined?`このSNSで${used}件${total!==undefined&&total!==null?` · 会社全体で${total}件中${usage.length}件使用中`:""}`:`このSNSで${used}件 / ${limit===null?"上限なし":`${limit}件まで`}`}{full?" · 接続枠がいっぱいです":""}</p>
        {!group.length && <p className="muted">まだ接続していません</p>}
        {group.map(account=>{
          const check=account.connectionCheck;
          const fresh=!!check && viewedAt-Date.parse(check.checkedAt)<86400000;
          const label=account.status!=="connected"?"再接続が必要":check?.status==="verified"&&fresh?"接続確認済み":check?.status==="attention"?"要確認":"接続情報を保存済み";
          return <article className="settings-connected-account" key={account.id}>
            <div className="settings-connected-heading"><div><b>{platform==="facebook"?"":"@"}{account.username}</b><small>{directInstagram(account)?"Facebookページ経由":platform==="instagram"?"Instagramログイン":"SNS認証で接続"}</small></div><span className={`badge ${label==="接続確認済み"?"published":"draft"}`}>{label}</span></div>
            <p className="connection-check-message">{check?.message || "接続情報は保存されています。現在の認証状態は「接続を確認」で確認できます"}</p>
            <dl className="settings-connection-times"><div><dt>接続確認</dt><dd>{time(check?.checkedAt)}</dd></div><div><dt>データ同期</dt><dd>{time(account.lastSyncedAt,"未取得")}</dd></div></dl>
            {check && <p className="note">{check.canPost===false?"投稿権限を確認してください　":""}{check.canFetchAnalytics===false?"分析権限を確認してください":""}</p>}
            {canConnect && <div className="settings-connected-actions">
              <button className="button small" disabled={busy||checking||demo} onClick={()=>onVerify(account.id)}>接続を確認</button>

              {directInstagram(account)?<form action="/api/oauth/start" method="get"><input type="hidden" name="accountId" value={account.id} /><button className="text-link" disabled={busy||demo}>再接続</button></form>:<button className="text-link" disabled={busy||demo||!zernioReady} onClick={()=>onConnect(platform,platform==="instagram"?"instagram_login":undefined,account.id)}>再接続</button>}
              <button className="text-link" disabled={busy} aria-expanded={adding===platform&&replaceId===account.id} onClick={async ()=>{
                if((adding!==platform||replaceId!==account.id) && !(await confirmAction("新しい認証が完了すると接続先を変更します。このアカウントの予約投稿は下書きに戻り、過去の投稿・分析データは残ります。続けますか？"))) return;
                setReplaceId(account.id);setAdding(adding===platform&&replaceId===account.id?null:platform);
              }}>{adding===platform&&replaceId===account.id?"変更を閉じる":"接続先を変更"}</button>

            </div>}
            {canConnect && <div className="settings-data-actions"><button className="text-link" disabled={busy||account.status!=="connected"} onClick={()=>onSync(account.id)}>最新データを同期</button>{directInstagram(account)&&!account.zernio&&<button className="text-link" disabled={busy||demo||!zernioReady} onClick={()=>onConnect("instagram","facebook_login",account.id)}>コメントを追加連携</button>}</div>}
          </article>;
        })}
        {adding===platform&&canConnect&&<div className="settings-add-connection">
          {platform==="instagram"?<><p>接続方法を選んでください。どちらもビジネス／クリエイターアカウントが必要です</p><div className="instagram-connect-choices"><div><button className="button primary" disabled={busy||demo||!zernioReady} onClick={()=>onConnect("instagram","instagram_login",replaceId,!!replaceId)}>Instagramで接続</button><small>Facebookアカウントは不要です</small></div><div><form action="/api/oauth/start" method="get">{replaceId&&<input type="hidden" name="replaceId" value={replaceId}/>}<button className="button" disabled={busy||demo}>Facebookで接続</button></form><small>連携済みのFacebookページを選びます</small></div></div></>:<><p>{platformNames[platform]}で認証すると、このワークスペースに保存されます</p><button className="button primary" disabled={busy||demo||!zernioReady} onClick={()=>onConnect(platform,undefined,replaceId,!!replaceId)}>{platformNames[platform]}の認証へ進む</button></>}
        </div>}
        {platform==="instagram"&&<p className="note">広告レポートには、広告を閲覧できるFacebookアカウントの接続が必要です</p>}
      </section>;
    })}
    {!canConnect&&<p className="note">閲覧専用のアカウントでは接続を変更できません</p>}
  </section>;
}
