import test from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../lib/seed';
import { reconcileInstagramMedia } from '../lib/remote-posts';

test('complete Instagram inventory hides removed posts but preserves stories, drafts, other accounts and metrics', () => {
  const s = seed(), base = s.posts[0];
  s.posts = ['missing','present','story','draft','foreign'].map((id,i) => ({...base,id,accountId:i===4?'other':'own',externalId:id,status:i===3?'draft':'published',placement:i===2?'story':undefined,deletedAt:undefined}));
  const metrics = JSON.stringify(s.metrics);
  reconcileInstagramMedia(s,'own',['present'],'2026-12-14T00:00:00Z');
  assert.equal(s.posts[0].deletedAt,'2026-12-14T00:00:00Z');
  assert.ok(s.posts.slice(1).every(p=>!p.deletedAt));
  assert.equal(JSON.stringify(s.metrics), metrics);
  const version=s.posts[0].version;
  reconcileInstagramMedia(s,'own',[]);
  assert.equal(s.posts[0].version,version);
});
