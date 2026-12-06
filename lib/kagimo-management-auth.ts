import { createPublicKey, verify } from "node:crypto";
import { AppError } from "./model";
export const KAGIMO_MANAGEMENT_ISSUER = "https://www.kagimo.app";
export const KAGIMO_MANAGEMENT_AUDIENCE =
  "https://signal-tool.com/api/management";
export const KAGIMO_MANAGEMENT_SCOPE = "signal:management:read";
export type ManagementPrincipal = {
  actorSubject: string;
  organizations: string[];
  clientId: string;
};
export function managementConfiguration(env: NodeJS.ProcessEnv = process.env) {
  return {
    enabled: env.KAGIMO_ADMIN_API_ENABLED === "1",
    publicKey: env.KAGIMO_ADMIN_API_PUBLIC_KEY,
    keyId: env.KAGIMO_ADMIN_API_KEY_ID,
    clientId: env.KAGIMO_ADMIN_API_CLIENT_ID || "kagimo-signal-management",
  };
}
export function validOrganizationId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_:-]{1,128}$/.test(value);
}
// A separate M2M key; no dependency on OIDC discovery or contract credentials.
export function authenticateManagement(
  req: Request,
  config = managementConfiguration(),
  now = Math.floor(Date.now() / 1000),
): ManagementPrincipal {
  if (!config.enabled) throw new AppError(404, "APIが見つかりません。");
  if (!config.publicKey || !config.keyId)
    throw new AppError(503, "管理APIの接続設定が未完了です。");
  let key;
  try {
    key = createPublicKey(config.publicKey.replace(/\\n/g, "\n"));
    if (
      key.asymmetricKeyType !== "rsa" ||
      (key.asymmetricKeyDetails?.modulusLength || 0) < 2048
    )
      throw Error();
  } catch {
    throw new AppError(503, "管理APIの接続設定を確認してください。");
  }
  try {
    const bearer = req.headers.get("authorization");
    if (!bearer?.startsWith("Bearer ") || bearer.length > 8192) throw Error();
    const parts = bearer.slice(7).split(".");
    if (
      parts.length !== 3 ||
      parts.some((v) => !v || !/^[A-Za-z0-9_-]+$/.test(v))
    )
      throw Error();
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString());
    if (
      header.alg !== "RS256" ||
      header.typ !== "JWT" ||
      header.kid !== config.keyId ||
      header.crit
    )
      throw Error();
    if (
      !verify(
        "RSA-SHA256",
        Buffer.from(`${parts[0]}.${parts[1]}`),
        key,
        Buffer.from(parts[2], "base64url"),
      )
    )
      throw Error();
    const c = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    if (
      c.iss !== KAGIMO_MANAGEMENT_ISSUER ||
      c.aud !== KAGIMO_MANAGEMENT_AUDIENCE ||
      c.sub !== config.clientId
    )
      throw Error();
    if (
      !Number.isSafeInteger(c.iat) ||
      !Number.isSafeInteger(c.exp) ||
      c.iat > now + 5 ||
      c.exp <= now ||
      c.exp - c.iat > 60 ||
      c.exp <= c.iat ||
      c.iat < now - 65
    )
      throw Error();
    if (c.nbf !== undefined && (!Number.isSafeInteger(c.nbf) || c.nbf > now))
      throw Error();
    if (
      typeof c.actor_subject !== "string" ||
      !c.actor_subject.length ||
      c.actor_subject.length > 200
    )
      throw Error();
    if (
      typeof c.scope !== "string" ||
      !c.scope.split(" ").includes(KAGIMO_MANAGEMENT_SCOPE)
    )
      throw Error();
    if (
      !Array.isArray(c.organization_ids) ||
      !c.organization_ids.length ||
      c.organization_ids.length > 100 ||
      c.organization_ids.some(
        (id: unknown) => id !== "*" && !validOrganizationId(id),
      )
    )
      throw Error();
    return {
      actorSubject: c.actor_subject,
      organizations: [...new Set<string>(c.organization_ids)],
      clientId: c.sub,
    };
  } catch {
    throw new AppError(401, "管理APIの認証情報を確認してください。");
  }
}
export function assertManagementOrganization(
  p: ManagementPrincipal,
  id: string,
) {
  if (!validOrganizationId(id))
    throw new AppError(400, "会社IDを確認してください。");
  if (!p.organizations.includes("*") && !p.organizations.includes(id))
    throw new AppError(403, "この会社の情報を取得する権限がありません。");
}
