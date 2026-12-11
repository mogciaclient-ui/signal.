import type {SiteTracking} from './site-tracking';
export function trackingScript(config:Pick<SiteTracking,'origin'|'pixelId'|'pixelMode'|'enabled'|'revision'|'inquiry'|'application'>&{capability:string;collector:string;preview:boolean;appOrigin:string}){
 return String.raw`(function(c){
 'use strict';
 if(location.origin!==(c.preview?c.appOrigin:c.origin))return;
 var challenge='',test=false,consent=false,ready=false,seen={},store='signal-test:'+c.capability;
 try{var m=location.hash.match(/^#signal_test=([A-Za-z0-9_-]{32})$/);if(m){challenge=m[1];sessionStorage.setItem(store,JSON.stringify({challenge:challenge,at:Date.now()}));history.replaceState(null,'',location.pathname+location.search);}else{var saved=JSON.parse(sessionStorage.getItem(store)||'null');if(saved&&Date.now()-saved.at<600000)challenge=saved.challenge;}test=!!challenge;}catch(e){}
 if(window.SignalSite&&window.SignalSite.capability===c.capability)return;
 function receipt(kind){if(!test)return;fetch(c.collector,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',headers:{'Content-Type':'text/plain'},body:JSON.stringify({challenge:challenge,kind:kind,source:c.preview?'preview':'website'}),keepalive:true}).catch(function(){});}
 function pixel(){if(ready||!consent||!c.enabled||test)return;var f=window.fbq;
  if(c.pixelMode==='install'){
   if(!f){f=window.fbq=function(){f.callMethod?f.callMethod.apply(f,arguments):f.queue.push(arguments)};if(!window._fbq)window._fbq=f;f.push=f;f.loaded=true;f.version='2.0';f.queue=[];var script=document.createElement('script');script.async=true;script.src='https://connect.facebook.net/en_US/fbevents.js';document.head.appendChild(script);}
   f('set','autoConfig',false,c.pixelId);f('init',c.pixelId);
  }else if(!f)return;
  ready=true;if(c.pixelMode==='install')f('trackSingle',c.pixelId,'PageView');
 }
 function complete(goal,id){if(goal!=='inquiry'&&goal!=='application')return false;if(!test&&(!consent||!c.enabled))return false;pixel();if(!test&&!ready)return false;
  var k='signal-complete:'+c.capability+':'+c.revision+':'+(test?challenge:'live')+':'+goal+':'+(id||location.pathname);if(seen[k])return false;
  try{if(sessionStorage.getItem(k))return false;sessionStorage.setItem(k,'1')}catch(e){}seen[k]=true;
  if(test)receipt(goal);else window.fbq('trackSingle',c.pixelId,goal==='inquiry'?'Lead':'SubmitApplication');return true;
 }
 function check(){if(!test&&!consent)return;var path=location.pathname.replace(/\/$/,'')||'/';['inquiry','application'].forEach(function(g){if(c[g].mode==='page'&&c[g].path===path)complete(g);});}
 window.SignalSite={capability:c.capability,grantConsent:function(){window.signalTrackingConsent=true;consent=true;pixel();check();},revokeConsent:function(){window.signalTrackingConsent=false;consent=false;},complete:complete};
 window.addEventListener('signal:consent',function(){if(window.signalTrackingConsent===true)window.SignalSite.grantConsent();else window.SignalSite.revokeConsent();});
 if(test){receipt('loaded');receipt('page_view');check();}else if(window.signalTrackingConsent===true)window.SignalSite.grantConsent();
 window.addEventListener('popstate',check);
 window.addEventListener('signal:page-change',check);
})(__CONFIG__);`.replace('__CONFIG__',JSON.stringify(config).replace(/</g,'\\u003c'));
}
