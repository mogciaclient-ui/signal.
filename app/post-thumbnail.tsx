"use client";
import Image from 'next/image';
import {useState} from 'react';
export default function PostThumbnail({src,label='画像なし',className=''}:{src?:string|null;label?:string;className?:string}){
 const [failed,setFailed]=useState<string>();
 return <span className={`post-thumbnail ${className}`}>
  {src&&failed!==src?<Image src={src} alt="" width={160} height={160} sizes="120px" unoptimized loading="lazy" onError={()=>setFailed(src)}/>:<span className="post-thumbnail-fallback">{['リール','動画'].includes(label)&&<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m10 9 5 3-5 3V9ZM3 8h18M7 4l3 4m4-4 3 4"/></svg>}<span>{label}</span></span>}
 </span>;
}
