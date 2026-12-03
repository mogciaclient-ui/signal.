// Transfer only approved database and GCP runtime settings to Vercel Production.
// No Meta app secret or OpenAI key is copied by this script.
import { execFileSync, spawnSync } from "node:child_process";
const project = "signal-9b304";
function gcloud(args) {
  return execFileSync("gcloud", [...args, "--project=" + project], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
const deployment = JSON.parse(
  gcloud([
    "run",
    "services",
    "describe",
    "signal-v2-staging",
    "--region=asia-northeast1",
    "--format=json",
  ]),
);
const source = deployment.spec.template.spec.containers[0].env;
function secret(name, version) {
  return gcloud(["secrets", "versions", "access", version, "--secret=" + name]);
}
const dbUrl = new URL(secret("signal-v2-supabase-runtime", "2"));
if (
  dbUrl.hostname !== "aws-0-ap-northeast-1.pooler.supabase.com" ||
  !decodeURIComponent(dbUrl.username).startsWith("signal_v2_app.")
)
  throw new Error("Unexpected database endpoint or role");
dbUrl.port = "6543";
for (const key of ["sslrootcert", "sslmode", "sslcert", "sslkey"])
  dbUrl.searchParams.delete(key);
const values = [
  { key: "DATABASE_URL", value: dbUrl.toString(), private: true },
  {
    key: "DATABASE_CA_CERT",
    value: secret("signal-v2-supabase-ca", "1"),
    private: true,
  },
];
for (const key of [
  "GOOGLE_CLOUD_PROJECT",
  "MEDIA_BUCKET",
  "TOKEN_KMS_KEY",
  "META_APP_ID",
  "META_API_VERSION",
  "TASKS_LOCATION",
  "TASKS_QUEUE",
  "JOB_SERVICE_ACCOUNT",
  "JOB_AUDIENCE",
]) {
  const item = source.find((e) => e.name === key);
  if (!item?.value) throw new Error("Missing source " + key);
  values.push({ key, value: item.value, private: false });
}
values.push(
  { key: "APP_URL", value: "https://signal-tool.com", private: false },
  {
    key: "JOB_BASE_URL",
    value: "https://signal-v2-staging-1034222802879.asia-northeast1.run.app",
    private: false,
  },
  {
    key: "GCP_SERVICE_ACCOUNT_EMAIL",
    value: "signal-vercel-production@signal-9b304.iam.gserviceaccount.com",
    private: false,
  },
  {
    key: "GCP_WORKLOAD_IDENTITY_PROVIDER",
    value:
      "projects/1034222802879/locations/global/workloadIdentityPools/signal-vercel/providers/production",
    private: false,
  },
);
for (const { key, value, private: sensitive } of values) {
  const r = spawnSync(
    "vercel",
    [
      "env",
      "add",
      key,
      "production",
      sensitive ? "--sensitive" : "--no-sensitive",
      "--visibility",
      sensitive ? "secret" : "config",
      "--project",
      "prj_2d8Pf8t9JzMFnH5DOsBawcSxHAEB",
      "--scope",
      "mogcia-client",
      "--force",
      "--yes",
    ],
    { input: value, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  );
  if (r.status !== 0)
    throw new Error(
      "Could not register " + key + "; credential output suppressed",
    );
  console.log(
    "Registered " +
      key +
      " in Production (" +
      (sensitive ? "Secret" : "Config") +
      ")",
  );
}
