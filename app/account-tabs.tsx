"use client";
import type {Account} from '../lib/model';
import {accountPlatform,platformNames,type SocialPlatform} from '../lib/accounts';
import styles from './account-tabs.module.css';

export default function AccountTabs({accounts,platform,value,busy,onChange,onAdd}:{accounts:Account[];platform:SocialPlatform;value:string;busy:boolean;onChange:(id:string)=>void;onAdd?:()=>void}){
 const items=accounts.filter(a=>!a.replacedBy&&accountPlatform(a)===platform);
 if(!items.length&&!onAdd)return null;
 return <div className={styles.bar}><div className={styles.tabs} role="tablist" aria-label={`${platformNames[platform]}アカウント`}>
 {items.map((account,index)=><button type="button" role="tab" key={account.id} aria-selected={account.id===value} tabIndex={account.id===value?0:-1} disabled={busy} onClick={()=>onChange(account.id)} onKeyDown={event=>{
  const next=event.key==='ArrowRight'?(index+1)%items.length:event.key==='ArrowLeft'?(index+items.length-1)%items.length:event.key==='Home'?0:event.key==='End'?items.length-1:-1;
  if(next<0)return;event.preventDefault();const buttons=event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');buttons?.[next]?.focus();
  // Activate explicitly to preserve the unsaved-changes confirmation.
 }}><span>{platform==='facebook'?'':'@'}{account.username}</span></button>)}
 </div>{onAdd&&<button type="button" className={styles.add} disabled={busy} onClick={onAdd}>＋ アカウントを追加</button>}</div>;
}
