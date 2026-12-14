import test from "node:test";
import assert from "node:assert/strict";
import { socialRoute, socialUrl, routeAccount } from "../lib/social-routing";
import type { Account } from "../lib/model";
const accounts=[{id:"ig1",username:"one"},{id:"ig2",platform:"instagram",username:"two"},{id:"fb",platform:"facebook",username:"Page"},{id:"tt",platform:"tiktok",username:"TikTok"}] as Account[];
test("SNS route overrides the saved selection and absent SNS never shows another account",()=>{
 assert.equal(routeAccount(accounts,"facebook",null,"tt"),"fb");
 assert.equal(routeAccount(accounts,"instagram",null,"ig2"),"ig2");
 assert.equal(routeAccount(accounts,"instagram","ig1","ig2"),"ig1");
 assert.equal(routeAccount(accounts,"instagram","fb","ig2"),"ig2");
 assert.equal(routeAccount(accounts.filter(a=>a.id!=="fb"),"facebook",null,"ig1"),"");
});
test("navigation and SNS switching retain the page and query without doubled prefixes",()=>{
 assert.equal(socialUrl("facebook","/instagram/studio/posts"),"/facebook/studio/posts");
 assert.equal(socialUrl("tiktok","/studio/new?edit=post#preview","tt"),"/tiktok/studio/new?edit=post&account=tt#preview");
 assert.equal(socialUrl("instagram","/inbox"),"/instagram/inbox");
 assert.equal(socialUrl("facebook","/insight/ads?account=ig1"),"/facebook/ads");
 assert.equal(socialUrl("instagram","/privacy"),"/privacy");
 assert.equal(socialUrl("instagram","https://example.com"),"https://example.com");
 assert.equal(socialUrl("instagram","//example.com"),"//example.com");
});
test("legacy pages and old comment URLs resolve to the same page in each SNS",()=>{
 assert.deepEqual(socialRoute("/dashboard"),{page:"/dashboard"});
 assert.deepEqual(socialRoute("/facebook/dashboard"),{platform:"facebook",page:"/dashboard"});
 assert.deepEqual(socialRoute("/instagram/studio/comments"),{platform:"instagram",page:"/inbox"});
 assert.deepEqual(socialRoute("/studio/comments"),{page:"/inbox"});
 assert.deepEqual(socialRoute("/tiktok"),{platform:"tiktok",page:"/dashboard"});
});

test("settings stays scoped to the selected SNS and account",()=>{
 assert.equal(socialUrl("instagram","/settings","ig1"),"/instagram/settings?account=ig1");
 assert.equal(socialUrl("facebook","/instagram/settings?connection=connected&account=ig1"),"/facebook/settings?connection=connected");
});

test("Instagram-only Inbox switches other networks to their dashboard",()=>{
 assert.equal(socialUrl("tiktok","/instagram/inbox?account=ig1"),"/tiktok/dashboard");
 assert.equal(socialUrl("facebook","/inbox"),"/facebook/dashboard");
});

test("legacy campaign links now open the creative brief under Strategy",()=>{
 assert.deepEqual(socialRoute("/instagram/studio/campaigns"),{platform:"instagram",page:"/strategy/briefs"});
 assert.equal(socialUrl("tiktok","/studio/campaigns?campaign=rough-1"),"/tiktok/strategy/briefs?campaign=rough-1");
});

test("Common profile lives under Settings for every social platform and old profile links resolve there",()=>{
 for(const platform of ["instagram","facebook","tiktok"] as const){
  assert.deepEqual(socialRoute(`/${platform}/strategy/profile`),{platform,page:"/settings/profile"});
  assert.equal(socialUrl(platform,"/strategy/profile"),`/${platform}/settings/profile`);
 }
});

test("ads has its own route and legacy URLs preserve query parameters",()=>{
 assert.deepEqual(socialRoute('/instagram/insight/ads'),{platform:'instagram',page:'/ads'});
 assert.equal(socialUrl('instagram','/insight/ads?adsConnection=connected','ig1'),'/instagram/ads?adsConnection=connected&account=ig1');
 assert.equal(socialUrl('tiktok','/instagram/ads'),'/tiktok/dashboard');
});

test('old approval links resolve to the post list for every SNS',()=>{for(const platform of ['instagram','facebook','tiktok'] as const){assert.deepEqual(socialRoute(`/${platform}/studio/approvals`),{platform,page:'/studio/posts'});assert.equal(socialUrl(platform,'/studio/approvals'),`/${platform}/studio/posts`)}});
