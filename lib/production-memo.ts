import {AppError,type StrategyPlan,type StrategySlot,type Post} from './model';
export type MemoType='feed'|'carousel'|'reel'|'story';
export type ProductionMemo={version:1;revision:number;generatedAt:string;editedByUser:boolean;type:MemoType;sourceSignature:string;stale?:boolean;
 common:{goal:string;audience:string;keyMessage:string;strengths:string[];cta:string;avoid:string[]};
 caption:{hooks:string[];outline:string[];mustInclude:string[];hashtags:string[];lengthGuide:string};
 reel:{durationSec:15|30|60;scenes:{from:number;to:number;visual:string;telop:string;narration:string}[];shotList:string[];editNotes:string[];coverText:string}|null;
 carousel:{pages:{headline:string;content:string;imageNotes:string}[]}|null;
 story:{pages:{content:string;connection:string;sticker:string}[]}|null;
};
export const memoType=(format:string,placement?:string):MemoType=>placement==='story'?'story':format==='video'?'reel':format==='carousel'?'carousel':'feed';
export const memoTypeNames:Record<MemoType,string>={feed:'フィード',carousel:'カルーセル',reel:'リール',story:'ストーリーズ'};
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new AppError(400,'制作メモの形式を確認してください');return v as Record<string,unknown>};
function str(v:unknown,max=500,empty=false){if(typeof v!=='string'||[...v].length>max||(!empty&&!v.trim()))throw new AppError(400,'制作メモの文字数・入力内容を確認してください');return v.trim()}
function list(v:unknown,min:number,max:number,size=300){if(!Array.isArray(v)||v.length<min||v.length>max)throw new AppError(400,'制作メモの項目数を確認してください');return v.map(x=>str(x,size))}
export function parseProductionMemo(value:unknown,type:MemoType):Pick<ProductionMemo,'common'|'caption'|'reel'|'carousel'|'story'>{
 const v=object(value),c=object(v.common),a=object(v.caption);
 const common={goal:str(c.goal),audience:str(c.audience),keyMessage:str(c.keyMessage),strengths:list(c.strengths,0,2,120),cta:str(c.cta),avoid:list(c.avoid,0,6)};
 const caption={hooks:list(a.hooks,3,3,40),outline:list(a.outline,1,8,100),mustInclude:list(a.mustInclude,0,8,100),hashtags:list(a.hashtags,0,5,80),lengthGuide:str(a.lengthGuide,80)};
 if(new Set(caption.hooks).size!==3||new Set(caption.hashtags.map(x=>x.toLowerCase())).size!==caption.hashtags.length||caption.hashtags.some(x=>!/^#[^\s#]+$/u.test(x)))throw new AppError(400,'1行目の案・ハッシュタグを確認してください');
 if(/絶対|必ず|業界一/.test(JSON.stringify({...common,avoid:undefined})+JSON.stringify(caption)))throw new AppError(400,'成果を言い切る表現を避けてください');
 let reel:ProductionMemo['reel']=null,carousel:ProductionMemo['carousel']=null,story:ProductionMemo['story']=null;
 if(type==='reel'){
  const r=object(v.reel);if(![15,30,60].includes(Number(r.durationSec))||!Array.isArray(r.scenes)||r.scenes.length<2||r.scenes.length>12)throw new AppError(400,'リールの尺・構成表を確認してください');
  let last=0;const scenes=r.scenes.map((x:unknown,i:number)=>{const s=object(x);if(typeof s.from!=='number'||typeof s.to!=='number'||!Number.isInteger(s.from)||!Number.isInteger(s.to)||s.from!==last||s.to<=s.from||s.to>Number(r.durationSec)||(i===0&&s.to!==3))throw new AppError(400,'構成表は0〜3秒から始め、尺まで連続させてください');last=s.to;return {from:s.from,to:s.to,visual:str(s.visual,300),telop:str(s.telop,150),narration:str(s.narration,300,true)}});
  if(last!==r.durationSec)throw new AppError(400,'構成表の最後を指定した尺に合わせてください');
  reel={durationSec:r.durationSec as 15|30|60,scenes,shotList:list(r.shotList,1,10,150),editNotes:list(r.editNotes,1,6,200),coverText:str(r.coverText,15)};
 }
 if(type==='feed'||type==='carousel'){const r=object(v.carousel);if(!Array.isArray(r.pages)||r.pages.length<(type==='carousel'?5:1)||r.pages.length>(type==='carousel'?8:1))throw new AppError(400,'画像の枚数を確認してください');carousel={pages:r.pages.map(x=>{const p=object(x);return {headline:str(p.headline,80),content:str(p.content,300),imageNotes:str(p.imageNotes,250)}})}}
 if(type==='story'){const r=object(v.story);if(!Array.isArray(r.pages)||r.pages.length<1||r.pages.length>5)throw new AppError(400,'ストーリーズの枚数を確認してください');story={pages:r.pages.map(x=>{const p=object(x);return {content:str(p.content,250),connection:str(p.connection,150),sticker:str(p.sticker,100,true)}})}}
 return {common,caption,reel,carousel,story};
}
const s=(maxLength=500)=>({type:'string',maxLength});const arr=(items:unknown,minItems:number,maxItems:number)=>({type:'array',items,minItems,maxItems});const obj=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
export const productionMemoSchema=obj({common:obj({goal:s(),audience:s(),keyMessage:s(),strengths:arr(s(120),0,2),cta:s(),avoid:arr(s(300),0,6)}),caption:obj({hooks:arr(s(40),3,3),outline:arr(s(100),1,8),mustInclude:arr(s(100),0,8),hashtags:arr(s(80),0,5),lengthGuide:s(80)}),reel:{anyOf:[{type:'null'},obj({durationSec:{type:'integer',enum:[15,30,60]},scenes:arr(obj({from:{type:'integer'},to:{type:'integer'},visual:s(300),telop:s(150),narration:s(300)}),2,12),shotList:arr(s(150),1,10),editNotes:arr(s(200),1,6),coverText:s(15)})]},carousel:{anyOf:[{type:'null'},obj({pages:arr(obj({headline:s(80),content:s(300),imageNotes:s(250)}),1,8)})]},story:{anyOf:[{type:'null'},obj({pages:arr(obj({content:s(250),connection:s(150),sticker:s(100)}),1,5)})]}});
export function replaceCaptionHook(caption:string,hook:string){return caption?hook+caption.slice(caption.indexOf('\n')<0?caption.length:caption.indexOf('\n')):hook}
export function addMemoTags(caption:string,tags:string[]){const existing=caption.match(/#[^\s#]+/gu)||[],seen=new Set(existing.map(t=>t.toLowerCase())),add=tags.filter(t=>{if(seen.has(t.toLowerCase()))return false;seen.add(t.toLowerCase());return true});if(existing.length+add.length>5||[...caption+'\n'+add.join(' ')].length>2200)return null;return caption+(add.length?(caption?'\n\n':'')+add.join(' '):'')}
export function memoDirection(plan:StrategyPlan){return {objective:plan.objective,purposes:plan.purposes,audience:plan.audience,offer:plan.offer,selections:plan.selections,voice:plan.voice,selected:plan.ai?.selected,events:plan.selections?.events,review:plan.reviewInputs}}
export function memoText(m:ProductionMemo,title='',date=''){
 const lines=[title,date+' '+memoTypeNames[m.type],'【共通】',`・狙い：${m.common.goal}`,`・届ける相手：${m.common.audience}`,`・一番伝えたいこと：${m.common.keyMessage}`,`・強み：${m.common.strengths.join('、')}`,`・最後の呼びかけ：${m.common.cta}`,`・避けること：${m.common.avoid.join('、')}`];
 if(m.reel)lines.push(`【リール編集・${m.reel.durationSec}秒】`,...m.reel.scenes.map(s=>`・${s.from}〜${s.to}秒：${s.visual}／テロップ「${s.telop}」${s.narration?'／声：'+s.narration:''}`),'撮る素材：'+m.reel.shotList.join('、'),'編集の指示：'+m.reel.editNotes.join('／'),'表紙：'+m.reel.coverText);
 if(m.carousel)lines.push('【画像の構成】',...m.carousel.pages.map((p,i)=>`・${i+1}枚目：${p.headline}／${p.content}／${p.imageNotes}`));
 if(m.story)lines.push('【ストーリーズ】',...m.story.pages.map((p,i)=>`・${i+1}枚目：${p.content}／${p.connection}／${p.sticker}`));
 return [...lines,'【キャプション】','1行目の案：',...m.caption.hooks.map(h=>'・'+h),'本文の流れ：'+m.caption.outline.join(' → '),'入れたい言葉：'+m.caption.mustInclude.join('、'),'タグ：'+m.caption.hashtags.join(' '),'文字数：'+m.caption.lengthGuide].join('\n');
}
export type MemoTarget={slotId?:string;postId?:string;type:MemoType;signature:string;base?:ProductionMemo};
export type MemoJob={id:string;accountId:string;month:string;actor:{subject:string;role:import('./model').Actor['role'];roleCap?:import('./model').Actor['role']};status:'queued'|'running'|'complete'|'failed';createdAt:string;heartbeatAt?:string;runId?:string;finishedAt?:string;error?:string;requestId:string;targets:MemoTarget[];prompt:string;typeOnly:boolean;percent:number};
export function memoSlotInput(s:StrategySlot){return {id:s.id,date:s.date,title:s.title,theme:s.theme,format:s.format,note:s.note}}
export function memoPostInput(p:Post){return {id:p.id,title:p.title,format:p.format,placement:p.placement}}

export const memoLeaseMs=20*60*1000;
export function memoLeaseActive(job:MemoJob,now=Date.now()){return ['queued','running'].includes(job.status)&&Date.parse(job.heartbeatAt||job.createdAt)>now-memoLeaseMs}
export function setSceneBoundary(reel:NonNullable<ProductionMemo['reel']>,index:number,to:number){
 if(index<=0||index>=reel.scenes.length-1||!Number.isInteger(to)||to<=reel.scenes[index].from||to>=reel.scenes[index+1].to)throw new AppError(400,'秒数は前後の場面の間で指定してください');
 return {...reel,scenes:reel.scenes.map((scene,i)=>i===index?{...scene,to}:i===index+1?{...scene,from:to}:scene)};
}
export function memoJobError(job?:{status:string;error?:string}){return job?.status==='failed'?job.error||'制作メモを作れませんでした。もう一度作成してください':''}

export function splitMemoScene(reel:NonNullable<ProductionMemo['reel']>,index:number){
 const scene=reel.scenes[index];if(index<1||!scene||scene.to-scene.from<2||reel.scenes.length>=12)throw new AppError(400,'この場面は分割できません');
 const middle=scene.from+Math.floor((scene.to-scene.from)/2);
 return {...reel,scenes:[...reel.scenes.slice(0,index),{...scene,to:middle},{...scene,from:middle},...reel.scenes.slice(index+1)]};
}
export function removeMemoScene(reel:NonNullable<ProductionMemo['reel']>,index:number){
 if(index<1||index>=reel.scenes.length||reel.scenes.length<=2)throw new AppError(400,'最初の3秒と、続く場面は残してください');
 const scenes=reel.scenes.map(s=>({...s})),[removed]=scenes.splice(index,1);
 if(scenes[index])scenes[index].from=removed.from;else scenes[index-1].to=removed.to;
 return {...reel,scenes};
}
export function resizeMemoPages(memo:ProductionMemo,count:number){
 const allowed=memo.type==='feed'?[1]:memo.type==='carousel'?[5,6,7,8]:memo.type==='story'?[1,2,3,4,5]:[];
 if(!allowed.includes(count))throw new AppError(400,'制作メモの枚数を確認してください');
 if(memo.type==='story'&&memo.story)return {...memo,story:{pages:Array.from({length:count},(_,i)=>memo.story!.pages[i]||{content:'',connection:'',sticker:''})}};
 if(memo.carousel)return {...memo,carousel:{pages:Array.from({length:count},(_,i)=>memo.carousel!.pages[i]||{headline:'',content:'',imageNotes:''})}};
 throw new AppError(400,'制作メモの形式を確認してください');
}
