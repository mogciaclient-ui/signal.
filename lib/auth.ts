import { sessionVerificationError } from "./session-errors";
import {hasKagimoSession,readKagimoSession} from "./kagimo";
import { firebaseProjectId } from "./firebase-project";
import { googleAuth } from "./google-auth";
import { cookies } from "next/headers";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { OAuth2Client } from "google-auth-library";
import { Actor, AppError, demo } from "./model";
import { DEMO_WORKSPACE } from "./seed";
export function adminAuth() {
  const projectId = firebaseProjectId();
  const name = `signal-auth-${projectId}`;
  const existing = getApps().find((app) => app.name === name);
  const app = existing || initializeApp({
      credential: {
        getAccessToken: async () => {
          const client = await googleAuth().getClient();
          const { token } = await client.getAccessToken();
          if (!token)
            throw new AppError(503, "Google Cloudの認証に失敗しました。");
          return {
            access_token: token,
            expires_in: Math.max(
              60,
              Math.floor(
                ((client.credentials.expiry_date || Date.now() + 3600000) -
                  Date.now()) /
                  1000,
              ),
            ),
          };
        },
      },
      projectId,
    }, name);
  return getAuth(app);
}
export async function sessionSubject(): Promise<string> {
  if (demo()) return "demo-owner";
  if(await hasKagimoSession())return (await readKagimoSession()).subject;
  const token = (await cookies()).get("signal-session")?.value;
  if (!token) throw new AppError(401, "Signalにログインしてください。");
  try {
    return (await adminAuth().verifyIdToken(token)).sub;
  } catch (error) {
    throw sessionVerificationError(error);
  }
}
export async function actor(): Promise<Actor> {
  if (demo())
    return {
      subject: "demo-owner",
      workspaceId: DEMO_WORKSPACE,
      role: "owner",
    };
  const jar = await cookies();
  if(await hasKagimoSession()){
    const session=await readKagimoSession();const workspaceId=jar.get('signal-workspace')?.value;
    const grant=session.workspaces.find(w=>w.id===workspaceId);
    if(!workspaceId||!grant)throw new AppError(403,'許可されたワークスペースを選択してください');
    return {subject:session.subject,workspaceId,role:'viewer',roleCap:grant.role,authAt:session.authAt.toISOString()};
  }
  const session = jar.get("signal-session")?.value;
  const workspaceId = jar.get("signal-workspace")?.value;
  if (!session) throw new AppError(401, "Signalにログインしてください。");
  let subject: string;
  try {
    subject = (await adminAuth().verifyIdToken(session)).sub;
  } catch (error) {
    throw sessionVerificationError(error);
  }
  if (!workspaceId || !/^[-a-f0-9]{36}$/i.test(workspaceId))
    throw new AppError(400, "ワークスペースを選択してください。");
  return { subject, workspaceId, role: "viewer" };
}
export function originCheck(req: Request) {
  const origin = req.headers.get("origin");
  const localDemo =
    demo() && ["127.0.0.1", "localhost"].includes(new URL(req.url).hostname);
  const expected =
    !localDemo && process.env.APP_URL
      ? new URL(process.env.APP_URL).origin
      : `${new URL(req.url).protocol}//${req.headers.get("host") || new URL(req.url).host}`;
  if (!origin || origin !== expected)
    throw new AppError(403, "このリクエストは許可されていません。");
}
export async function verifyJobRequest(req: Request): Promise<void> {
  if (!process.env.JOB_AUDIENCE || !process.env.JOB_SERVICE_ACCOUNT)
    throw new AppError(503, "ジョブ実行環境が未設定です。");
  const bearer = req.headers.get("authorization");
  if (!bearer?.startsWith("Bearer "))
    throw new AppError(401, "認証が必要です。");
  try {
    const ticket = await new OAuth2Client().verifyIdToken({
      idToken: bearer.slice(7),
      audience: process.env.JOB_AUDIENCE,
    });
    const p = ticket.getPayload();
    if (p?.email !== process.env.JOB_SERVICE_ACCOUNT || !p.email_verified)
      throw new Error();
  } catch {
    throw new AppError(403, "ジョブの認証に失敗しました。");
  }
}
export async function jobActor(req: Request): Promise<Actor> {
  await verifyJobRequest(req);
  const id = new URL(req.url).searchParams.get("workspace");
  if (!id || !/^[-a-f0-9]{36}$/i.test(id))
    throw new AppError(400, "workspaceが必要です。");
  return { subject: "scheduler", workspaceId: id, role: "owner", system: true };
}
