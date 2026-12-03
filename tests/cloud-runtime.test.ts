import test from "node:test";
import assert from "node:assert/strict";
import { databaseOptions } from "../lib/database-options";
import { googleAuthOptions } from "../lib/google-auth";
test("explicit database CA replaces file-based URL options without disabling certificate validation", () => {
  const result = databaseOptions(
    "postgresql://app:placeholder@db.example:6543/db?sslmode=verify-full&sslrootcert=%2Fvar%2Frun%2Fca.crt",
    "PUBLIC_CA",
  );
  assert.equal(
    new URL(result.connectionString!).searchParams.has("sslrootcert"),
    false,
  );
  assert.equal(
    new URL(result.connectionString!).searchParams.has("sslmode"),
    false,
  );
  assert.deepEqual(result.ssl, { ca: "PUBLIC_CA", rejectUnauthorized: true });
  assert.equal(new URL(result.connectionString!).port, "6543");
});
test("Cloud Run keeps its ADC settings and Vercel uses short-lived OIDC instead of private keys", () => {
  const oldProvider = process.env.GCP_WORKLOAD_IDENTITY_PROVIDER,
    oldAccount = process.env.GCP_SERVICE_ACCOUNT_EMAIL;
  try {
    delete process.env.GCP_WORKLOAD_IDENTITY_PROVIDER;
    assert.equal(googleAuthOptions().credentials, undefined);
    process.env.GCP_WORKLOAD_IDENTITY_PROVIDER =
      "projects/123/locations/global/workloadIdentityPools/signal/providers/production";
    process.env.GCP_SERVICE_ACCOUNT_EMAIL =
      "runtime@example.iam.gserviceaccount.com";
    const options = googleAuthOptions();
    assert.equal(options.credentials?.type, "external_account");
    assert.equal(options.credentials?.audience, "//iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/signal/providers/production");
    assert.equal(
      options.credentials?.subject_token_type,
      "urn:ietf:params:oauth:token-type:jwt",
    );
    assert.ok(
      options.credentials?.service_account_impersonation_url.includes(
        "runtime@example.iam.gserviceaccount.com",
      ),
    );
    assert.equal("private_key" in options.credentials!, false);
  } finally {
    if (oldProvider === undefined)
      delete process.env.GCP_WORKLOAD_IDENTITY_PROVIDER;
    else process.env.GCP_WORKLOAD_IDENTITY_PROVIDER = oldProvider;
    if (oldAccount === undefined) delete process.env.GCP_SERVICE_ACCOUNT_EMAIL;
    else process.env.GCP_SERVICE_ACCOUNT_EMAIL = oldAccount;
  }
});

test('runtime diagnostics classify cloud failures without returning provider messages',async()=>{
 const {runtimeFailure}=await import('../lib/runtime-errors');
 assert.equal(runtimeFailure(new Error('VERCEL_OIDC_TOKEN is missing: fake-private-value')),'oidc_token_missing');
 assert.equal(runtimeFailure(new Error('Permission iam.serviceAccounts.signBlob denied')),'service_account_signing_denied');
 assert.equal(runtimeFailure(new Error('fake-private-value')),'unclassified');
});
