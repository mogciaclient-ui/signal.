import { AppError } from "./model";

// Certificate lookup failures do not prove that a user's session expired.
export function sessionVerificationError(error: unknown) {
  const e = error as { code?: string; message?: string };
  const network = /network|fetch|request|ENOTFOUND|ECONN|ETIMEDOUT|certificate|public key|socket/i.test(e?.message || "");
  const invalidSession = [
    "auth/argument-error", "auth/invalid-id-token", "auth/id-token-expired",
    "auth/id-token-revoked", "auth/user-disabled", "auth/user-not-found",
  ].includes(e?.code || "");
  if (!network && invalidSession)
    return new AppError(401, "ログインの有効期限が切れました。改めてログインしてください。");
  return new AppError(503, "認証先に接続できません。時間を置いて再読み込みしてください。");
}

// A failed upstream refresh is not evidence that the local login was revoked.
export function kagimoSessionVerificationError(error:unknown){
 if(error instanceof AppError)return error;
 const e=error as {code?:string;error?:string};
 if(e?.code==='OAUTH_RESPONSE_BODY_ERROR'&&['invalid_grant','invalid_token'].includes(e.error||''))return new AppError(401,'ログインの有効期限が切れました。改めてログインしてください。');
 return new AppError(503,'kagimoへの接続を確認できません。時間をおいてもう一度お試しください。');
}
