"use client";
import {useId} from "react";
import {colorCode,colorNames} from "../lib/brand-design";
export function TextChoices({label,value,options,onChange,disabled}:{label:string;value:string;options:string[];onChange:(v:string)=>void;disabled:boolean}){
 const values=value?value.split(" / "):[],custom=values.filter(v=>!options.includes(v)).join(" / ");
 return <fieldset className="profile-choices" disabled={disabled}><legend>{label}</legend><div className="strategy-choice-chips">{options.map(v=><label key={v} className={values.includes(v)?"selected":""}><input type="checkbox" checked={values.includes(v)} onChange={e=>onChange((e.target.checked?[...values,v]:values.filter(x=>x!==v)).join(" / "))}/><span>{v}</span></label>)}</div><label>その他・補足<input maxLength={200} value={custom} onChange={e=>onChange([...values.filter(v=>options.includes(v)),e.target.value].filter(Boolean).join(" / "))}/></label></fieldset>;
}
export function ColorChoices({colors,onChange,disabled=false}:{colors:string[];onChange:(colors:string[])=>void;disabled?:boolean}){
 const listId=useId();
 return <fieldset disabled={disabled} className="profile-choices"><legend>ブランドの配色</legend><div className="brand-colors">{["メイン","サブ","アクセント"].map((label,i)=><div key={label}><label>{label}<input type="color" aria-label={`${label}の色を選択`} value={colorCode(colors[i]||"#ffffff")} onChange={e=>onChange(colors.map((v,n)=>n===i?e.target.value:v))}/></label><input aria-label={`${label}のカラーコード・色名`} list={listId} maxLength={24} value={colors[i]||""} placeholder="#ff8a15 / 水色" onChange={e=>onChange(colors.map((v,n)=>n===i?e.target.value:v))}/></div>)}</div><datalist id={listId}>{Object.keys(colorNames).map(v=><option key={v} value={v}/>)}</datalist></fieldset>;
}
