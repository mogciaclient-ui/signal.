import {brandColors} from "./brand-design";
import { AppError, assertContentEditor, type Actor, type State, type StrategyPlan } from "./model";
import { emptySelections, selectionOptions, strategyCandidates,companyStrengthCandidates,normalizeStrengths } from "./strategy-selections";
import { blankStrategy } from "./strategy";
export type ProfileData = {
  colors?: string[];
  name: string; website: string; industry: string; industryOther: string;
  services: string; strengths: string[]; strengthsDetail: string; goal: string;
  audience: string; tone: string; avoid: string; cta: string; themes: string[];
};
export type BusinessProfile = ProfileData & {revision:number; confirmedAt:string; updatedBy:string};
export const blankProfile = (): ProfileData => ({name:"",website:"",industry:"",industryOther:"",services:"",strengths:[],strengthsDetail:"",goal:"",audience:"",tone:"",avoid:"",cta:"",themes:[]});
function string(value:unknown,max:number) {
  if(typeof value!=="string" || value.length>max) throw new AppError(400,`入力内容を${max}文字以内で確認してください`);
  return value.trim();
}
export function websiteUrl(value: string) {
  let url:URL;
  try {url=new URL(value);} catch {throw new AppError(400,"公開HPのhttps://から始まるURLを入力してください");}
  if(url.protocol!=="https:" || url.username || url.password || (url.port && url.port!=="443") || url.hostname.endsWith(".") || [...value].some(c=>c.charCodeAt(0)<=32 || c==="\\")) throw new AppError(400,"認証情報や特殊な接続先を含まないHTTPSのURLを指定してください");
  url.hash="";
  return url;
}
export function validateProfile(input:unknown):ProfileData {
  if(!input || typeof input!=="object" || Array.isArray(input)) throw new AppError(400,"プロフィールの形式を確認してください");
  const v=input as Record<string,unknown>, p=blankProfile();
  for(const [key,max] of Object.entries({name:120,website:2000,industry:40,industryOther:100,services:1000,strengthsDetail:500,goal:100,audience:500,tone:500,avoid:500,cta:300}) as [Exclude<keyof ProfileData,"strengths"|"themes"|"colors">,number][]) p[key]=string(v[key]??"",max);
  if(v.colors!==undefined)p.colors=brandColors(v.colors);
  if(p.website) p.website=websiteUrl(p.website).href;
  if(p.industry && !selectionOptions.industry.includes(p.industry as never)) throw new AppError(400,"業種を選択してください");
  if(p.goal && !selectionOptions.goal.includes(p.goal as never)) throw new AppError(400,"目的を選択してください");
  const options=strategyCandidates(p.industry,p.goal);
  for(const [key,max] of [["strengths",3],["themes",6]] as const) {
    const values=v[key]??[];
    if(!Array.isArray(values) || values.length>max || values.some(x=>typeof x!=="string" || ![...options[key],...selectionOptions[key],...(key==="strengths"?companyStrengthCandidates(p.industry):[])].includes(x)) || new Set(values).size!==values.length) throw new AppError(400,"強み・発信テーマの選択内容を確認してください");
    p[key]=key==="strengths"?normalizeStrengths(values):values;
  }
  if(!p.name || !p.services) throw new AppError(400,"会社・ブランド名とサービス内容を入力してください");
  if(/[\r\n]/.test(p.industryOther)) throw new AppError(400,"業種の内容は1行で入力してください");
  if(p.industry==="その他" && !p.industryOther) throw new AppError(400,"その他の業種の内容を入力してください");
  return p;
}
export function saveProfile(state:State,actor:Actor,input:Record<string,unknown>) {
  assertContentEditor(actor);
  const old=state.workspace.profile;
  if(input.revision!==(old?.revision||0)) throw new AppError(409,"共通プロフィールが更新されています。再読み込みしてください");
  if(input.confirmed!==true) throw new AppError(400,"内容を確認してから保存してください");
  const profile:BusinessProfile={...validateProfile(input),revision:(old?.revision||0)+1,confirmedAt:new Date().toISOString(),updatedBy:actor.subject};
  state.workspace.profile=profile;
  return profile;
}
// Snapshots are always taken from server-owned data; the client only chooses a revision.
export function profileSnapshot(state:State,requested:unknown,old?:BusinessProfile,inheritOnCreate=true) {
  if(requested===undefined) return old ? structuredClone(old) : inheritOnCreate && state.workspace.profile ? structuredClone(state.workspace.profile) : undefined;
  if(old && requested===old.revision) return structuredClone(old);
  if(!state.workspace.profile || requested!==state.workspace.profile.revision) throw new AppError(409,"共通プロフィールが更新されています。内容を確認して取り込んでください");
  return structuredClone(state.workspace.profile);
}
export function planWithProfile(plan:StrategyPlan,profile:BusinessProfile,platform:"instagram"|"facebook"|"tiktok"):StrategyPlan {
  const existing=plan.selections||emptySelections(platform);
  const selections={...existing,industry:profile.industry,industryOther:profile.industryOther,strengths:normalizeStrengths(existing.strengths.length?existing.strengths:profile.strengths)};
  return {...plan,selections,profileSnapshot:structuredClone(profile)};
}
export function initialProfilePlan(month:string|undefined,profile:BusinessProfile|undefined,platform:"instagram"|"facebook"|"tiktok") {
  const plan=blankStrategy(month);
  return profile ? planWithProfile(plan,profile,platform) : plan;
}

export function profileContext(profile?:BusinessProfile) {
  if(!profile) return undefined;
  const {updatedBy,confirmedAt,goal,audience,tone,avoid,cta,themes,...context}=profile;
  void updatedBy;void confirmedAt;void goal;void audience;void tone;void avoid;void cta;void themes;
  return context;
}
