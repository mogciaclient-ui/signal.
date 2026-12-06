import {AppError} from "./model";
export const toneChoices=["親しみやすい","丁寧・誠実","落ち着きがある","明るく元気","専門的・信頼感","やわらかい","簡潔・端的","高級感","遊び心"];
export const avoidChoices=["効果を断言しない","強く煽らない","未確認の実績を使わない","他社を下げない","専門用語を使いすぎない","くだけすぎない","絵文字を使いすぎない","個人情報を載せない","価格・条件を省略しない"];
export const actionChoices=["プロフィールを見る","投稿を保存する","フォローする","コメントする","DMで相談する","LINEに登録する","ホームページを見る","予約する","購入する","採用ページを見る","応募する","イベントに申し込む"];
export const colorNames:Record<string,string>={水色:"#7dd3fc",青:"#2563eb",紺:"#1e3a5f",赤:"#ef4444",ピンク:"#f9a8d4",オレンジ:"#ff8a15",黄:"#facc15",緑:"#22c55e",紫:"#a78bfa",白:"#ffffff",黒:"#222222",グレー:"#9ca3af",ベージュ:"#e8dcc7",茶色:"#8b5e3c"};
export function colorCode(value:string){if(/^#[a-f0-9]{6}$/i.test(value))return value;if(/^#[a-f0-9]{3}$/i.test(value))return '#'+value.slice(1).split('').map(x=>x+x).join('');return colorNames[value]||"#dddddd"}
export function brandColors(value:unknown):string[]{
 if(!Array.isArray(value)||value.length!==3||value.some(v=>typeof v!=="string"||!v.trim()||v.length>24||!/^#[a-f0-9]{3}([a-f0-9]{3})?$/i.test(v)&&!/^\p{L}[\p{L}\p{N}ー・\s]{0,23}$/u.test(v)))throw new AppError(400,"配色はカラーコードまたは色名で3色を指定してください");
 return value.map(v=>v.trim());
}
export type VisualDesign={layout:"minimal"|"photo"|"editorial";colors:string[];showHeadline:boolean;showBody:boolean};
export const defaultDesign=(colors?:string[]):VisualDesign=>({layout:"minimal",colors:colors||["#ff8a15","#ffffff","#222222"],showHeadline:true,showBody:true});
export function validateDesign(value:unknown):VisualDesign{const d=value as VisualDesign;if(!d||!["minimal","photo","editorial"].includes(d.layout)||typeof d.showHeadline!=="boolean"||typeof d.showBody!=="boolean")throw new AppError(400,"デザインの選択内容を確認してください");return {...defaultDesign(),layout:d.layout,colors:brandColors(d.colors),showHeadline:d.showHeadline,showBody:d.showBody}}
