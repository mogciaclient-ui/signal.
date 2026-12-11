import test from 'node:test';import assert from 'node:assert/strict';
import {seed} from '../lib/seed';import {accountUsage,assertAccountCapacity} from '../lib/account-capacity';import {requireAccountLimit} from '../lib/kagimo-contract';import {replaceConnection} from '../lib/replace-connection';import {workspaceAccountLimits} from '../lib/account-limit-service';
test('Instagram 3 / Facebook 0 / TikTok 2 are independent limits and legacy totals still apply',()=>{
 const s=seed();s.accounts=[{...s.accounts[0],id:'ig1'},{...s.accounts[0],id:'ig2'},{...s.accounts[0],id:'ig3'}];s.workspace.accountLimits={instagram_accounts:3,facebook_accounts:0,tiktok_accounts:2,sns_accounts:5};
 assert.throws(()=>assertAccountCapacity(s,'instagram'));assert.throws(()=>assertAccountCapacity(s,'facebook'));assertAccountCapacity(s,'tiktok');
 const before=structuredClone(s);s.accounts.push({...s.accounts[0],id:'tt1',platform:'tiktok'});s.accounts.push({...s.accounts[0],id:'tt2',platform:'tiktok'});requireAccountLimit(before,s,{limits:s.workspace.accountLimits});assert.equal(accountUsage(s).sns_accounts,5);
 const full=structuredClone(s);s.accounts.push({...s.accounts[0],id:'tt3',platform:'tiktok'});assert.throws(()=>requireAccountLimit(full,s,{limits:s.workspace.accountLimits!}));
 requireAccountLimit(full,full,{limits:{sns_accounts:1,instagram_accounts:0,tiktok_accounts:0}}); // Reducing a contract never removes existing accounts.
 assert.throws(()=>requireAccountLimit(before,s,{limits:{sns_accounts:3}}));
});
test('changing one selected connection preserves other accounts and their scheduled posts',()=>{
 const s=seed(),old=s.accounts[0],second={...old,id:crypto.randomUUID(),username:'second'},next={...old,id:crypto.randomUUID(),username:'replacement'};s.accounts.push(second,next);
 const post={...s.posts[0],id:crypto.randomUUID(),accountId:second.id,status:'scheduled' as const};s.posts.push(post);
 replaceConnection(s,{subject:'admin',role:'owner',workspaceId:s.workspace.id},next.id,old.id);
 assert.equal(second.replacedBy,undefined);assert.equal(second.status,'connected');assert.equal(post.status,'scheduled');assert.equal(old.replacedBy,next.id);assert.equal(accountUsage(s).instagram_accounts,2);
});
test('quota service reads only the verified company, fails closed for additions and never enables full contract integration',async()=>{
 const env={NODE_ENV:'test' as const,KAGIMO_SOCIAL_LIMITS_ENABLED:'1',KAGIMO_SOCIAL_LIMITS_CLIENT_ID:'signal-social-limits',KAGIMO_SOCIAL_LIMITS_CLIENT_SECRET:'local-test-only'};const org=crypto.randomUUID();
 const db=()=>({query:async()=>({rows:[{organization_id:org}],rowCount:1})}) as unknown as ReturnType<NonNullable<Parameters<typeof workspaceAccountLimits>[1]>["db"]>;
 const paths:string[]=[];const fetcher=(async(url:string)=>{paths.push(url);return Response.json(url.endsWith('/token')?{access_token:'test-token',token_type:'Bearer'}:{organizationId:org,active:true,limits:{sns_accounts:5,instagram_accounts:3,facebook_accounts:0,tiktok_accounts:2}})}) as typeof fetch;
 const result=await workspaceAccountLimits(crypto.randomUUID(),{env,db,fetch:fetcher});assert.equal(result?.limits.instagram_accounts,3);assert.ok(paths.at(-1)?.endsWith(`/organizations/${org}/social-account-limits`));
 const failure=await workspaceAccountLimits(crypto.randomUUID(),{env,db,fetch:(async()=>{throw Error('Offline')}) as typeof fetch});assert.equal(failure?.limits.sns_accounts,0);assert.ok(failure?.error);
 const wrong=await workspaceAccountLimits(crypto.randomUUID(),{env,db,fetch:(async()=>Response.json({organizationId:crypto.randomUUID(),active:true,limits:{sns_accounts:null}})) as typeof fetch});assert.equal(wrong?.limits.sns_accounts,0);
 assert.equal(await workspaceAccountLimits(crypto.randomUUID(),{env,db:()=>({query:async()=>({rows:[],rowCount:0})}) as unknown as ReturnType<NonNullable<Parameters<typeof workspaceAccountLimits>[1]>["db"]>,fetch:fetcher}),null);
});
