import type { State } from './model';

/** Only call with a successfully exhausted, unfiltered Instagram /media list. */
export function reconcileInstagramMedia(state: State, accountId: string, ids: string[], at = new Date().toISOString()) {
  const available = new Set(ids);
  for (const post of state.posts) {
    if (post.accountId !== accountId || post.status !== 'published' || post.deletedAt ||
        !post.externalId || post.placement === 'story' || available.has(post.externalId)) continue;
    post.deletedAt = at;
    post.updatedAt = at;
    post.version++;
  }
}
