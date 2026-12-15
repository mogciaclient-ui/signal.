export type ReplyComment={from?:{username?:string};replies?:ReplyComment[];repliesHasMore?:boolean};
/** Missing authors or incomplete reply pages are unknown, never counted as zero. */
export function unrepliedComments(comments:ReplyComment[],username:string,hasMore:boolean){
 const owner=username.replace(/^@/,'').toLowerCase();let count=0,unknown=hasMore;
 for(const comment of comments){
  const author=comment.from?.username?.replace(/^@/,'').toLowerCase();
  if(author===owner)continue;
  if(!author){unknown=true;continue}
  if(comment.replies?.some(r=>r.from?.username?.replace(/^@/,'').toLowerCase()===owner))continue;
  if(comment.repliesHasMore!==false||!Array.isArray(comment.replies)||comment.replies.some(r=>!r.from?.username)){unknown=true;continue}
  count++;
 }
 return {count:unknown&&count===0?null:count,partial:unknown};
}
