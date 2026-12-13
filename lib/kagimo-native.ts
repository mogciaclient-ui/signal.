import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {kagimoEnabled,startKagimo,finishKagimo} from './kagimo';
import {kagimoSettings} from './kagimo-oidc';
import {protect,reveal} from './platform';
import {nativeAction,popupResult} from './native-login';
const options=()=>({httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax' as const,path:'/'});
export async function nativeKagimo(request:Request){
 if(!kagimoEnabled())return NextResponse.json({error:'メールアドレスとパスワードでログインしてください'},{status:404});
 const s=kagimoSettings(),jar=await cookies();
 return nativeAction(request,{origin:s.app,issuer:s.issuer,callback:s.callback,clientId:s.clientId,
  start:startKagimo,finish:url=>finishKagimo(new Request(url)),protect,reveal,
  read:async()=>jar.get('signal-kagimo-native')?.value,
  write:async(value,ttl)=>{jar.set('signal-kagimo-native',value,{...options(),maxAge:ttl});},
  markPopup:async state=>{jar.set('signal-kagimo-popup',state,{...options(),maxAge:600});}
 });
}
export async function kagimoCallback(request:Request){
 if(!kagimoEnabled())return NextResponse.redirect(new URL('/',request.url));
 const s=kagimoSettings(),jar=await cookies(),state=new URL(request.url).searchParams.get('state');
 const isPopup=Boolean(state&&jar.get('signal-kagimo-popup')?.value===state);
 try{const target=await finishKagimo(request);return isPopup?popupResult(s.app,state!,true,'/dashboard'):NextResponse.redirect(target);}
 catch(error){console.error('kagimo_callback_failed',error instanceof Error?error.name:'unknown');return isPopup?popupResult(s.app,state!,false,'/'):NextResponse.redirect(new URL('/kagimo?error=login',s.app));}
 finally{if(isPopup)jar.delete('signal-kagimo-popup');}
}
