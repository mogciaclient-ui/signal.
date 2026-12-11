"use client";
import {useId} from 'react';
export function PostThemeField({value,onChange,options,disabled=false}:{value:string;onChange:(value:string)=>void;options:string[];disabled?:boolean}){
 const id=useId(),known=[...new Set(options.filter(Boolean))],custom=!!value&&!known.includes(value);
 return <div className="post-theme-field"><label htmlFor={id}>発信テーマ</label><select id={id} value={custom?'__new':value} disabled={disabled} onChange={e=>onChange(e.target.value==='__new'?' ':e.target.value)}><option value="">選択してください</option>{known.map(t=><option key={t} value={t}>{t}</option>)}<option value="__new">新しいテーマを入力</option></select>{custom&&<input aria-label="新しい発信テーマ" value={value.trimStart()} maxLength={80} disabled={disabled} placeholder="例：社員の雰囲気、地域とのつながり" onChange={e=>onChange(e.target.value||' ')}/>}</div>;
}
