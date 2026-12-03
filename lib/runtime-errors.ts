// Report a fixed diagnostic category, never the provider's raw message or tokens.
export function runtimeFailure(error: unknown) {
  const message=error instanceof Error?error.message:"";
  const categories: Array<[string,RegExp]>=[
    ["oidc_token_missing",/OIDC.*(?:missing|not found)|VERCEL_OIDC_TOKEN|x-vercel-oidc-token|AccessTokenMissing/i],
    ["oidc_exchange_failed",/exchange.*(?:token|audience)|RefreshAccessTokenFailed/i],
    ["workload_trust_rejected",/invalid_grant|unauthorized_client|attribute condition/i],
    ["workload_audience_rejected",/invalid_target|audience/i],
    ["service_account_impersonation_denied",/iam.serviceAccounts.getAccessToken/i],
    ["service_account_signing_denied",/iam.serviceAccounts.signBlob|signBlob.*denied/i],
    ["service_account_email_missing",/without.*client_email|client_email.*required/i],
    ["cloud_permission_denied",/permission.*denied|PERMISSION_DENIED/i],
  ];
  return categories.find(([,pattern])=>pattern.test(message))?.[0]||"unclassified";
}
