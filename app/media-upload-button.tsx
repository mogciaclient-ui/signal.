"use client";
import {useRef} from 'react';
import {SignalLoader} from '../components/SignalLoader';
export default function MediaUploadButton({label,accept,multiple=false,disabled,busy,onFiles}:{label:string;accept:string;multiple?:boolean;disabled:boolean;busy:boolean;onFiles:(files:FileList)=>void}){
 const input=useRef<HTMLInputElement>(null);
 return <><button type="button" className="upload-button media-upload-button" disabled={disabled||busy} onClick={()=>input.current?.click()} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!disabled&&!busy&&e.dataTransfer.files.length)onFiles(e.dataTransfer.files)}}><span aria-hidden="true">＋</span>{busy?<SignalLoader size="inline"/>:label}<small>クリック・ドラッグで追加</small></button><input ref={input} type="file" hidden accept={accept} multiple={multiple} aria-label={label} disabled={disabled||busy} onChange={e=>{if(e.target.files?.length)onFiles(e.target.files);e.target.value=''}}/></>;
}
