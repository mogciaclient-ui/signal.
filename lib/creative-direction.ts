import {roughNeedsRevision} from "./review-flow";
import { AppError, assertContentEditor, assertRole, type Actor, type Campaign } from "./model";
export function assertDirectionApproved(campaign: Campaign) {
  if (campaign.direction?.status !== "approved" || campaign.direction.approvedRevision !== campaign.revision)
    throw new AppError(409, "制作の方向性を確認し、お客さんのOKを受けてから制作に進んでください。");
}
export function reviewDirection(campaign: Campaign, actor: Actor, revision: unknown, action: unknown, message: unknown = "") {
  if (campaign.revision !== revision) throw new AppError(409, "ラフが更新されています。再読み込みしてください。");
  if (typeof message !== "string" || message.length > 1000) throw new AppError(400,"修正内容は1000文字以内で入力してください。");
  let status: NonNullable<Campaign["direction"]>["status"];
  if (action === "submit") {
    assertContentEditor(actor);
    if (campaign.direction?.status === "pending" || campaign.direction?.status === "approved") throw new AppError(409,"このラフは確認依頼済みです。");
    if(!campaign.referenceImage)throw new AppError(400,"見え方を確認するための参考画像を追加してください");
    if (!campaign.tone?.trim() || !campaign.outline?.trim()) throw new AppError(400,"トーンと構成を入力してください。");
    if(roughNeedsRevision(campaign)&&!message.trim())throw new AppError(400,"修正した内容を入力してから再提出してください");
    status = "pending";
  } else {
    assertRole(actor, ["owner", "approver"]);
    if (campaign.direction?.status !== "pending") throw new AppError(409,"確認待ちのラフを選択してください。");
    if (action === "approve") {if(!campaign.referenceImage)throw new AppError(400,"見え方を確認するための参考画像を追加してください");status = "approved";}
    else if (action === "request_changes" && message.trim()) status = "changes_requested";
    else throw new AppError(400,"修正内容を入力してください。");
  }
  const at = new Date().toISOString();
  campaign.revision++;
  campaign.updatedAt = at;
  campaign.direction = {status, ...(status === "approved" ? {approvedRevision:campaign.revision} : {}), message:message.trim(), actor:actor.subject, at};
  campaign.directionHistory = [...(campaign.directionHistory || []), {...campaign.direction, revision:campaign.revision}].slice(-50);
  return campaign;
}
