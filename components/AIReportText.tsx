import {Fragment} from 'react';
import styles from './AIReportText.module.css';

// Render text only: AI responses never become HTML or executable links.
export function AIReportText({text}:{text:string}){
 const lines=text.replace(/^\s*```[^\n]*\n?/gm,'').split('\n');
 return <div className={styles.text}>{lines.map((raw,index)=>{
  const heading=/^\s{0,3}#{1,6}\s+/.test(raw);
  const line=raw.replace(/^\s{0,3}#{1,6}\s+/,'').replace(/^\s*>\s?/,'').replace(/^\s*[-*+]\s+/,'・').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/`([^`]+)`/g,'$1').replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g,'$1').replace(/(?<!_)_([^_\n]+)_(?!_)/g,'$1');
  if(/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line))return null;
  if(!line.trim())return <div className={styles.space} key={index}/>;
  const content=line.split(/(\*\*[^*\n]+\*\*|__[^_\n]+__)/g).map((part,i)=>/^(\*\*|__)/.test(part)?<mark key={i}>{part.slice(2,-2)}</mark>:<Fragment key={i}>{part}</Fragment>);
  return <p key={index}>{heading?<mark>{content}</mark>:content}</p>;
 })}</div>;
}
