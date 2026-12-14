import type {Post,State} from './model';
/** Kept for stored payload compatibility; publishing no longer requires approval. */
export function requiresPostApproval(_state:Pick<State,'workspace'>,_post:Pick<Post,'approvalRequired'|'operatorApprovalRequired'>){void _state;void _post;return false;}
/** Old review items become drafts, never reservations. */
export function retirePostApprovals(state:State){state.workspace.approvalRequired=false;for(const post of state.posts){delete post.approvalRequired;delete post.operatorApprovalRequired;post.approvedVersion=null;if(['pending_approval','rejected'].includes(post.status)){post.status='draft';post.scheduledAt=null;post.updatedAt=new Date().toISOString();}}}
