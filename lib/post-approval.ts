import type {Post,State} from './model';
export function requiresPostApproval(state:Pick<State,'workspace'>,post:Pick<Post,'approvalRequired'|'operatorApprovalRequired'>){
 return post.approvalRequired??(state.workspace.approvalRequired||!!post.operatorApprovalRequired);
}
