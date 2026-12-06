"use client";
import Image from "next/image";
import type {Media,Post} from "../lib/model";
import {mediaExpiresAt,ownedMediaPath} from "../lib/media-policy";
export function MediaThumbnail({media,video=false}:{media?:Media;video?:boolean}){
 if(media?.removedAt)return <span className="expired-media" aria-label="素材の保存期限が終了">保存期限終了</span>;
 return video?<video src={media?.url} muted preload="metadata" aria-label="動画サムネイル"/>:<Image unoptimized width={64} height={64} src={media?.url||"/sample-0.svg"} alt=""/>;
}
export function MediaFiles({post,workspaceId}:{post:Post;workspaceId:string}){
 const files=post.media.filter(m=>ownedMediaPath(workspaceId,m.path));
 if(!files.length)return null;
 const expiry=post.status==="published"?mediaExpiresAt(post.publishedAt):undefined;
 return <details className="media-files"><summary>{files.every(m=>m.removedAt)?"素材の保存期限終了":"素材を保存"}</summary><div>{expiry&&<p className="note">{new Date(expiry).toLocaleDateString("ja-JP",{timeZone:"Asia/Tokyo"})}以降に自動削除 · 必要な素材は保存してください</p>}{files.map((m,i)=>m.removedAt?<span key={m.id} className="note">素材{i+1}：保存期限終了</span>:<a key={m.id} href={`/api/posts/${post.id}/media/${m.id}/download`} className="text-link">{m.mime.startsWith("video/")?"動画":"画像"}{i+1}をダウンロード</a>)}{post.status==="published"&&<p className="note">SNS上の投稿・文章・分析データは残ります</p>}</div></details>;
}
