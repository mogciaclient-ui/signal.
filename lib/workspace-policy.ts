import { AppError, assertRole, type Actor, type State } from "./model";
export function setApprovalPolicy(state: State, actor: Actor, required: unknown) {
  assertRole(actor,["admin","operator"]);
  if (typeof required !== "boolean") throw new AppError(400,"承認ルールの形式が正しくありません。");
  state.workspace.approvalRequired=required;
}
