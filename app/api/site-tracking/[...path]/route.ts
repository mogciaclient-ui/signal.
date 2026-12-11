import {NextResponse} from 'next/server';
import {withTracking} from '../../../../lib/site-tracking-store';
import {AppError} from '../../../../lib/model';
import {validTrackingTest,recordTrackingTest} from '../../../../lib/site-tracking';
import {trackingScript} from '../../../../lib/site-tracking-script';
export const runtime='nodejs';
const noStore={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
async function boundedBody(req:Request){
 const reader=req.body?.getReader();if(!reader)return '';const decoder=new TextDecoder();let text='',bytes=0;
 try{for(;;){const chunk=await reader.read();if(chunk.done)break;bytes+=chunk.value.byteLength;if(bytes>500){await reader.cancel();throw new AppError(413,'テスト情報が大きすぎます')}text+=decoder.decode(chunk.value,{stream:true});}return text+decoder.decode();}finally{reader.releaseLock()}
}
async function handle(req:Request,ctx:{params:Promise<{path:string[]}>}){
 try{
  const url=new URL(req.url),[route]= (await ctx.params).path;
  const cap=url.searchParams.get('site');
  const local=process.env.NODE_ENV!=='production',appOrigin=new URL(process.env.APP_URL||url.origin).origin;
  if(req.method==='GET'&&route==='script'){
   const c=await withTracking(cap,false,c=>structuredClone(c));
   const preview=url.searchParams.has('preview');if(preview&&(!local||!validTrackingTest(c,url.searchParams.get('preview'))))throw new AppError(403,'テストを開始し直してください');
   const code=trackingScript({origin:c.origin,pixelId:c.pixelId,pixelMode:c.pixelMode,enabled:c.enabled,revision:c.revision,inquiry:c.inquiry,application:c.application,capability:String(cap),collector:new URL(`/api/site-tracking/collect?site=${encodeURIComponent(String(cap))}`,appOrigin).href,preview,appOrigin});
   return new Response(code,{headers:{...noStore,'Content-Type':'application/javascript; charset=utf-8','Cross-Origin-Resource-Policy':'cross-origin'}});
  }
  if(req.method==='POST'&&route==='collect'){
   const raw=await boundedBody(req);
   let body:Record<string,unknown>;try{body=JSON.parse(raw)}catch{throw new AppError(400,'テスト情報を確認してください')}
   if(!body||typeof body!=='object'||Array.isArray(body))throw new AppError(400,'テスト情報を確認してください');
   const origin=req.headers.get('origin')||'';
   await withTracking(cap,true,c=>recordTrackingTest(c,body,origin,appOrigin,local));
   return new Response(null,{status:204,headers:{...noStore,'Access-Control-Allow-Origin':origin,Vary:'Origin'}});
  }
  if(req.method==='GET'&&route==='preview'&&local){
   const c=await withTracking(cap,false,c=>structuredClone(c)),challenge=url.searchParams.get('challenge');
   if(!validTrackingTest(c,challenge))throw new AppError(403,'テストを開始し直してください');
   const src=`/api/site-tracking/script?site=${encodeURIComponent(String(cap))}&preview=${encodeURIComponent(String(challenge))}`;
   const html=`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>計測コードの動作確認</title><style>body{font:16px system-ui;max-width:650px;margin:60px auto;padding:24px;color:#222}button{background:#ff8a15;color:white;padding:16px;border:0;margin:10px;cursor:pointer}p{line-height:1.8}</style><h1>計測コードの動作確認</h1><p>ローカル専用のテストです。Metaへのイベント送信や実サイトへの設置は行いません</p><p>本番サイトはまだ計測確認済みになりません</p><button onclick="SignalSite.complete('inquiry')">問い合わせ完了をテスト</button><button onclick="SignalSite.complete('application')">応募完了をテスト</button><script src="${src}" defer></script></html>`;
   return new Response(html,{headers:{...noStore,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"}});
  }
  throw new AppError(404,'ページが見つかりません');
 }catch(e){return NextResponse.json({error:e instanceof AppError?e.message:'計測テストを受信できませんでした'},{status:e instanceof AppError?e.status:503,headers:noStore});}
}
export const GET=handle;export const POST=handle;
