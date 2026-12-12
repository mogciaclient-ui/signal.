import test from 'node:test';import assert from 'node:assert/strict';import {seed} from '../lib/seed';import {enrichLocalTikTok} from '../lib/local-social-preview';
test('local TikTok enrichment is GET-only, tenant scoped and stable across fresh state reads',async()=>{
 const original=seed(),account={...original.accounts[0],id:crypto.randomUUID(),platform:'tiktok' as const,provider:'zernio' as const,status:'connected',zernio:{accountId:'a'.repeat(24),profileId:'b'.repeat(24)}};
 original.accounts=[account];original.posts=[];original.metrics=[];const snapshot=structuredClone(original);let calls=0;
 const fetcher=(async(url,init)=>{calls++;assert.ok(String(url).startsWith('https://zernio.com/api/v1/analytics?'));assert.equal(new URL(String(url)).searchParams.get('accountId'),account.zernio.accountId);assert.equal(init?.method,'GET');assert.equal(init?.body,undefined);assert.equal(init?.redirect,'error');
 const row={status:'published',publishedAt:'2026-12-11T11:00:00Z',content:'最新投稿',mediaItems:[{type:'image',url:'https://media.example.com/new.jpg'}],platforms:[{platform:'tiktok',accountId:account.zernio.accountId,status:'published',platformPostId:'new-tiktok-post',syncStatus:'synced',analytics:{views:30,likes:2}}]};return Response.json({posts:[row,{...row,platforms:[{...row.platforms[0],accountId:'foreign',platformPostId:'foreign-post'}]}],pagination:{pages:1}})}) as typeof fetch;
 const first=structuredClone(original),second=structuredClone(original);await enrichLocalTikTok(first,fetcher,'test-key');await enrichLocalTikTok(second,fetcher,'test-key');
 assert.equal(calls,1);assert.equal(first.posts.length,1);assert.equal(first.posts[0].title,'最新投稿');assert.equal(first.posts[0].id,second.posts[0].id);assert.equal(first.metrics[0].postId,first.posts[0].id);assert.equal(first.posts[0].media[0].url,'https://media.example.com/new.jpg');assert.deepEqual(original,snapshot);
});

test('provider photo metadata wins over TikTok video-shaped URLs and refreshes imported types',async()=>{
 const {mergeZernioAnalytics}=await import('../lib/zernio-sync');const s=seed(),a={...s.accounts[0],platform:'tiktok' as const,zernio:{accountId:'own',profileId:'profile'}};s.accounts=[a];s.posts=[];
 const row={postId:'photo',accountId:'own',platform:'tiktok',status:'published',publishedAt:'2026-12-11T11:00:00Z',mediaType:'carousel',platformPostUrl:'https://www.tiktok.com/@example/video/123',mediaItems:[{type:'image',url:'https://example.com/image.jpg'}]};
 mergeZernioAnalytics(s,a,[row],undefined);assert.equal(s.posts[0].format,'carousel');s.posts[0].format='video';mergeZernioAnalytics(s,a,[row],undefined);assert.equal(s.posts[0].format,'carousel');
 mergeZernioAnalytics(s,a,[{...row,postId:'video',mediaType:'video',mediaItems:[{type:'video',url:'https://example.com/video.mp4'}]}],undefined);assert.equal(s.posts[1].format,'video');
});
