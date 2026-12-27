import {AppError,assertContentEditor,event,type Actor,type State} from './model';
/** Atomically swap future local reservations; versions prevent concurrent editor overwrites. */
export function swapGridReservations(state:State,actor:Actor,input:Record<string,unknown>,now=Date.now()){
 assertContentEditor(actor);
 const a=state.posts.find(p=>p.id===input.firstId&&p.accountId===input.accountId&&!p.deletedAt),b=state.posts.find(p=>p.id===input.secondId&&p.accountId===input.accountId&&!p.deletedAt);
 if(!a||!b||a.id===b.id)throw new AppError(404,'入れ替える予約投稿を選んでください');
 if(a.version!==input.firstVersion||b.version!==input.secondVersion)throw new AppError(409,'投稿が更新されています。読み込み直してください');
 for(const p of [a,b])if(p.status!=='scheduled'||!p.scheduledAt||!Number.isFinite(Date.parse(p.scheduledAt))||Date.parse(p.scheduledAt)<=now||p.zernioPostId||p.leaseUntil&&Date.parse(p.leaseUntil)>now)throw new AppError(409,'未来の予約済み投稿だけを入れ替えられます');
 [a.scheduledAt,b.scheduledAt]=[b.scheduledAt,a.scheduledAt];
 for(const p of [a,b]){p.version++;if(p.approvedVersion!==null)p.approvedVersion=p.version;p.updatedAt=new Date(now).toISOString();event(state,p,actor,'schedule_reordered','プロフィールグリッドで予約日時を入れ替えました')}
 return {posts:[a,b]};
}
