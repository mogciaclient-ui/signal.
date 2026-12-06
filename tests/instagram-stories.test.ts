import test from "node:test";import assert from "node:assert/strict";
import {seed} from "../lib/seed";import {mergeInstagramStories} from "../lib/instagram-stories";
test("story sync preserves owned drafts, merges by native identity and keeps unavailable metrics unknown",()=>{
 const s=seed(),a=s.accounts[0];
 const row={id:"123456789",mediaType:"VIDEO",mediaUrl:"https://cdn.example.com/story.mp4",timestamp:"2026-12-06T00:00:00Z",metrics:{views:42,reach:20,replies:0,exits:-1,linkClicks:null}};
 const first=mergeInstagramStories(s,a,[row],"2026-12-06T01:00:00Z");assert.equal(first.imported,1);
 const p=s.posts.find(p=>p.externalId===row.id)!;assert.equal(p.placement,"story");assert.equal(p.storyExpired,false);assert.equal(p.format,"video");
 assert.equal(s.metrics.some(m=>m.postId===p.id&&m.key==="exits"),false);
 assert.equal(mergeInstagramStories(s,a,[{...row,expired:true}],"2026-12-07T01:00:00Z").imported,0);assert.equal(p.storyExpired,true);
 const other={...a,id:crypto.randomUUID()};mergeInstagramStories(s,other,[row]);assert.equal(s.posts.filter(p=>p.externalId===row.id).length,2);
 p.deletedAt=new Date().toISOString();assert.equal(mergeInstagramStories(s,a,[row]).imported,0);
 assert.equal(mergeInstagramStories(s,a,[{...row,id:"bad/id"},{...row,id:"44",timestamp:"bad"}]).imported,0);
});
