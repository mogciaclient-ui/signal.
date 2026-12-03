import { GoogleAuth } from "google-auth-library";
import { getVercelOidcToken } from "@vercel/oidc";
import { AppError } from "./model";

let auth: GoogleAuth | undefined;
export function googleAuthOptions() {
  const projectId = process.env.GOOGLE_CLOUD_PROJECT;
  const provider = process.env.GCP_WORKLOAD_IDENTITY_PROVIDER;
  if (!provider) return { projectId };
  const account = process.env.GCP_SERVICE_ACCOUNT_EMAIL;
  if (!account)
    throw new AppError(503, "Google Cloudの接続設定が不足しています。");
  const audience = `//iam.googleapis.com/${provider}`;
  const tokenAudience = `https://iam.googleapis.com/${provider}`;
  const credentials = {
    type: "external_account",
    audience,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${account}:generateAccessToken`,
    subject_token_supplier: {
      getSubjectToken: () => getVercelOidcToken({ audience: tokenAudience }),
    },
  };
  return {
    projectId,
    credentials,
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  };
}

export function googleAuth() {
  return (auth ||= new GoogleAuth(googleAuthOptions()));
}
