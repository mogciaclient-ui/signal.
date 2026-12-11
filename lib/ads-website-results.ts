// Preserve missing Meta fields as unknown. Generic clicks include interactions
// within Meta and must never stand in for outbound website clicks.
export type AdAction={action_type:string;value:string};
export type WebsiteResults={outboundClicks:number|null;landingPageViews:number|null;events:AdAction[]};
export function adNumber(value:unknown):number|null{
 if((typeof value!=='string'&&typeof value!=='number')||(typeof value==='string'&&!value.trim()))return null;
 const n=Number(value);return Number.isFinite(n)&&n>=0?n:null;
}
export function cleanAdActions(input:unknown):AdAction[]{
 if(!Array.isArray(input))return [];
 const actions:AdAction[]=[];const ambiguous=new Set<string>();
 for(const entry of input.slice(0,1000)){
  if(!entry||typeof entry!=='object')continue;
  const {action_type,value}=entry as Record<string,unknown>;
  const n=adNumber(value);
  if(typeof action_type!=='string'||!/^[a-zA-Z0-9_.:-]{1,180}$/.test(action_type)||n===null)continue;
  // Repeated entries from additional action breakdowns are ambiguous: do not
  // sum overlapping attribution or dimension totals.
  if(actions.some(a=>a.action_type===action_type)){ambiguous.add(action_type);continue;}
  actions.push({action_type,value:String(n)});
 }
 return actions.filter(a=>!ambiguous.has(a.action_type));
}
export function websiteResults(row:{actions?:unknown;outbound_clicks?:unknown}):WebsiteResults{
 const actions=cleanAdActions(row.actions),outbound=cleanAdActions(row.outbound_clicks);
 const value=(rows:AdAction[],type:string)=>adNumber(rows.find(a=>a.action_type===type)?.value);
 return {outboundClicks:value(outbound,'outbound_click'),landingPageViews:value(actions,'landing_page_view'),events:actions.filter(a=>a.action_type.startsWith('offsite_conversion.')&&a.action_type!=='offsite_conversion.fb_pixel_custom')};
}
export const websiteEventLabel=(type:string)=>({
 'offsite_conversion.fb_pixel_lead':'見込み客獲得（Lead）',
 'offsite_conversion.fb_pixel_contact':'問い合わせ（Contact）',
 'offsite_conversion.fb_pixel_complete_registration':'登録完了',
 'offsite_conversion.fb_pixel_purchase':'購入',
 'offsite_conversion.fb_pixel_submit_application':'応募送信',
} as Record<string,string>)[type]||`サイトのイベント：${type.replace(/^offsite_conversion\./,'')}`;
export function websiteSummary(rows:{website?:WebsiteResults}[],inquiryEvent:string,applicationEvent:string){
 const aggregate=(get:(row:WebsiteResults)=>number|null)=>{
  const values=rows.map(r=>r.website?get(r.website):null),known=values.filter((v):v is number=>v!==null);
  return {value:known.length?known.reduce((n,v)=>n+v,0):null,known:known.length,total:rows.length};
 };
 const event=(r:WebsiteResults,key:string)=>key?adNumber(r.events.find(e=>e.action_type===key)?.value):null;
 return {outboundClicks:aggregate(r=>r.outboundClicks),landingPageViews:aggregate(r=>r.landingPageViews),inquiries:aggregate(r=>event(r,inquiryEvent)),applications:aggregate(r=>event(r,applicationEvent))};
}
