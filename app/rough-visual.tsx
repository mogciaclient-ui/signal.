"use client";
import {useEffect,useRef,useState} from "react";
import type {Campaign} from "../lib/model";
import {defaultDesign} from "../lib/brand-design";
import {drawStudioSlide} from "./studio-canvas";
export default function RoughVisual({draft}:{draft:Campaign}){
 const canvas=useRef<HTMLCanvasElement>(null),[error,setError]=useState("");
 useEffect(()=>{let active=true;const target=document.createElement("canvas");drawStudioSlide(target,{headline:draft.title.slice(0,40),body:(draft.outline||"構成を入力すると、ここに反映されます").slice(0,60),imagePrompt:"",background:draft.referenceImage},draft.profileSnapshot?.name||"",undefined,draft.design||defaultDesign()).then(()=>{if(active&&canvas.current){canvas.current.width=1080;canvas.current.height=1080;canvas.current.getContext("2d")?.drawImage(target,0,0);setError("")}}).catch(e=>{if(active)setError((e as Error).message)});return()=>{active=false}},[draft.title,draft.outline,draft.referenceImage,draft.design,draft.profileSnapshot?.name]);
 return <aside className="rough-visual"><h3>見え方のラフ</h3><canvas ref={canvas} aria-label="参考画像・配色・文字配置のラフ"/>{!draft.referenceImage&&<p className="note">参考画像を追加して、写真・配色・文字配置を確認しましょう</p>}{error&&<p role="alert">{error}</p>}<p className="note">参考画像とレイアウトの確認用です。公開用の画像は制作時に仕上げます</p></aside>;
}
