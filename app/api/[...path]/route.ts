import { runtimeFailure } from "../../../lib/runtime-errors";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { writeFile, readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { actor, adminAuth, jobActor, originCheck } from "../../../lib/auth";
import { AppError, assertRole, demo, getPost } from "../../../lib/model";
import { database, withState } from "../../../lib/store";
import { saveDraft, transition } from "../../../lib/workflow";
import { saveStrategy } from "../../../lib/strategy";
import { generateAI, selectAI, aiUsage } from "../../../lib/ai";
import { aiConfiguration } from "../../../lib/ai-provider";
import { enqueue, runPublish, runSync } from "../../../lib/jobs";
import { storage, signedMedia } from "../../../lib/platform";
import {
  startOAuth,
  finishOAuth,
  pages,
  connectPage,
} from "../../../lib/oauth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };
async function handler(req: Request, context: Context) {
  try {
    const parts = (await context.params).path;
    const route = parts.join("/");
    const url = new URL(req.url);
    if (route === "public-config")
      return NextResponse.json({
        demo: demo(),
        firebase: {
          apiKey: process.env["NEXT_PUBLIC_" + "FIREBASE_API_KEY"],
          authDomain: process.env["NEXT_PUBLIC_" + "FIREBASE_AUTH_DOMAIN"],
          projectId: process.env["NEXT_PUBLIC_" + "FIREBASE_PROJECT_ID"],
        },
      });
    if (process.env.SIGNAL_MAINTENANCE === "1")
      throw new AppError(503, "データ移行中です。しばらくしてから再度お試しください。");
    if (route === "session" && req.method === "POST") {
      originCheck(req);
      const body = await req.json();
      const decoded = await adminAuth().verifyIdToken(body.idToken);
      const found = await database().query(
        "SELECT workspace_id FROM memberships WHERE auth_subject=$1 ORDER BY workspace_id LIMIT 1",
        [decoded.sub],
      );
      if (!found.rows[0])
        throw new AppError(403, "ワークスペースへの招待が必要です。");
      const jar = await cookies();
      jar.set("signal-session", body.idToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: Math.max(
          0,
          Math.min(3600, decoded.exp - Math.floor(Date.now() / 1000)),
        ),
      });
      jar.set("signal-workspace", found.rows[0].workspace_id, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
      });
      return NextResponse.json({ ok: true });
    }
    if (parts[0] === "jobs") {
      const a = await jobActor(req);
      if (req.method !== "POST") throw new AppError(405, "POSTが必要です。");
      if (parts[1] === "publish" && parts[2])
        return NextResponse.json(await runPublish(a, parts[2]));
      if (parts[1] === "sync") {
        const accounts = await withState(a, false, (s) =>
          s.accounts.filter((x) => x.status === "connected").map((x) => x.id),
        );
        return NextResponse.json({
          results: await Promise.allSettled(
            accounts.map((id) => runSync(a, id)),
          ),
        });
      }
      if (parts[1] === "dispatch") {
        const posts = await withState(a, false, (s) =>
          s.posts.filter((p) => p.status === "scheduled"),
        );
        const results = await Promise.allSettled(
          posts.map((p) =>
            enqueue(a.workspaceId, p.id, p.version, p.scheduledAt!),
          ),
        );
        return NextResponse.json({
          checked: posts.length,
          failed: results.filter((x) => x.status === "rejected").length,
        });
      }
      throw new AppError(404, "ジョブが見つかりません。");
    }
    const a = await actor();
    if (req.method === "POST") originCheck(req);
    if(route==="ai/config")return NextResponse.json(await withState(a,false,s=>({...aiConfiguration(),usage:aiUsage(s)})));
    if(route==="ai/generate"&&req.method==="POST"){
      const b=await req.json();if(!b||typeof b!=="object"||Array.isArray(b))throw new AppError(400,"入力形式が正しくありません。");
      const result=await generateAI(a,b);
      if("stale"in result&&result.stale)return NextResponse.json({error:"生成中に計画が変更されました。再読み込みしてください。"},{status:409});
      return NextResponse.json(result);
    }
    if(route==="ai/select"&&req.method==="POST"){
      const b=await req.json();if(!b||typeof b!=="object")throw new AppError(400,"入力形式が正しくありません。");
      return NextResponse.json({plan:await withState(a,true,s=>selectAI(s,a,b))});
    }
    if (route === "oauth/start") {
      if (demo()) throw new AppError(400, "デモではFacebookに接続しません。");
      return NextResponse.redirect(await startOAuth(a));
    }
    if (route === "oauth/callback") {
      await finishOAuth(a, url);
      return NextResponse.redirect(new URL("/settings?selectPage=1", url));
    }
    if (route === "oauth/pages")
      return NextResponse.json({
        pages: (await pages(a)).map((p) => ({
          id: p.id,
          name: p.name,
          hasInstagram: !!p.instagram_business_account,
        })),
      });
    if (route === "oauth/connect" && req.method === "POST") {
      await connectPage(a, (await req.json()).pageId);
      return NextResponse.json({ ok: true });
    }
    if (route === "state") {
      const state = await withState(a, false, (s) => structuredClone(s));
      const media = state.posts.flatMap((p) => p.media);
      if (!demo())
        for (const m of media)
          if (m.path.startsWith(`workspaces/${a.workspaceId}/`))
            m.url = await signedMedia(m.path);
      return NextResponse.json({
        ...state,
        accounts: state.accounts.map(({ tokenEncrypted, ...safe }) => {
          void tokenEncrypted;
          return safe;
        }),
        role: a.role,
        demo: demo(),
      });
    }
    if (route === "upload" && req.method === "POST") {
      await withState(a, false, () => assertRole(a, ["owner", "editor"]));
      const form = await req.formData();
      const file = form.get("file");
      if (
        !(file instanceof File) ||
        file.size > 8 * 1024 * 1024 ||
        !["image/jpeg", "image/png"].includes(file.type)
      )
        throw new AppError(
          400,
          "8MB以内のJPEGまたはPNG画像を選択してください。",
        );
      const data = Buffer.from(await file.arrayBuffer());
      const image = sharp(data, { limitInputPixels: 40_000_000 }).rotate();
      const meta = await image.metadata();
      if (!meta.width || !meta.height)
        throw new AppError(400, "画像を読み込めません。");
      const ratio = meta.width / meta.height;
      if (ratio < 0.8 || ratio > 1.91)
        throw new AppError(400, "画像の縦横比は4:5〜1.91:1にしてください。");
      const result = await image
        .resize({ width: 1080, withoutEnlargement: true })
        .jpeg({ quality: 90 })
        .toBuffer({ resolveWithObject: true });
      const id = crypto.randomUUID();
      const storagePath = `workspaces/${a.workspaceId}/${id}.jpg`;
      if (demo()) {
        await mkdir(path.join(process.cwd(), ".local", "uploads"), {
          recursive: true,
        });
        await writeFile(
          path.join(process.cwd(), ".local", "uploads", `${id}.jpg`),
          result.data,
        );
      } else
        await storage()
          .file(storagePath)
          .save(result.data, { contentType: "image/jpeg", resumable: false });
      return NextResponse.json({
        id,
        path: storagePath,
        url: demo() ? `/api/media/${id}` : await signedMedia(storagePath),
        mime: "image/jpeg",
        width: result.info.width,
        height: result.info.height,
      });
    }
    if (
      parts[0] === "media" &&
      demo() &&
      /^[-a-f0-9]{36}$/i.test(parts[1] || "")
    ) {
      const bytes = await readFile(
        path.join(process.cwd(), ".local", "uploads", `${parts[1]}.jpg`),
      );
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "image/jpeg",
          "Cache-Control": "private, max-age=3600",
        },
      });
    }
    if (route === "posts" && req.method === "POST") {
      const b = await req.json();
      const post = await withState(a, true, (s) => {
        const p = saveDraft(s, a, b, b.version);
        if (b.action) {
          if (!["submit", "schedule"].includes(b.action))
            throw new AppError(400, "保存時の操作が不正です。");
          transition(s, a, p.id, b.action, p.version);
        }
        return p;
      });
      if (post.status === "scheduled") {
        try {
          await enqueue(
            a.workspaceId,
            post.id,
            post.version,
            post.scheduledAt!,
          );
        } catch {
          return NextResponse.json({
            post,
            warning:
              "予約は保存済みですが配信キューに未登録です。5分ごとの定期処理で再試行します。登録が完了するまで予約時刻の公開を保証できません。",
          });
        }
      }
      return NextResponse.json({ post });
    }
    if (parts[0] === "posts" && parts[1] && req.method === "POST") {
      const b = await req.json();
      const post = await withState(a, true, (s) =>
        transition(s, a, parts[1], b.action, b.version, b.message),
      );
      if (post.status === "scheduled") {
        try {
          await enqueue(
            a.workspaceId,
            post.id,
            post.version,
            post.scheduledAt!,
          );
        } catch {
          return NextResponse.json({
            post,
            warning:
              "予約は保存済みですが配信キューに未登録です。5分ごとの定期処理で再試行します。登録が完了するまで予約時刻の公開を保証できません。",
          });
        }
      }
      return NextResponse.json({ post });
    }
    if (route === "sync" && req.method === "POST") {
      await withState(a, false, () => assertRole(a, ["owner", "editor"]));
      if (demo())
        return NextResponse.json({
          message: "デモデータです。実際のInstagramには接続しません。",
        });
      const id = (await req.json()).accountId;
      return NextResponse.json(await runSync(a, id));
    }
    if (route === "strategy" && req.method === "POST") {
      const body = await req.json();
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError(400, "計画の形式が正しくありません。");
      const plan = await withState(a, true, s => saveStrategy(s, a, body));
      return NextResponse.json({ plan });
    }
    if (route === "workspace" && req.method === "POST") {
      const b = await req.json();
      await withState(a, true, (s) => {
        assertRole(a, ["owner"]);
        s.workspace.approvalRequired = !!b.approvalRequired;
      });
      return NextResponse.json({ ok: true });
    }
    if (route === "disconnect" && req.method === "POST") {
      const b = await req.json();
      await withState(a, true, (s) => {
        assertRole(a, ["owner"]);
        const account = s.accounts.find((x) => x.id === b.accountId);
        if (!account) throw new AppError(404, "接続がありません。");
        account.tokenEncrypted = undefined;
        account.status = "disconnected";
        account.scopes = [];
        for (const p of s.posts.filter(
          (p) => p.accountId === account.id && p.status === "scheduled",
        )) {
          p.status = "draft";
          p.approvedVersion = null;
        }
      });
      return NextResponse.json({ ok: true });
    }
    throw new AppError(404, "APIが見つかりません。");
  } catch (error) {
    const status = error instanceof AppError ? error.status : 500;
    console.error(
      JSON.stringify({
        event: "api_request_failed",
        endpoint: new URL(req.url).pathname,
        status,
        errorName: error instanceof Error ? error.name : "Unknown",
        category: runtimeFailure(error),
        oidcHeaderPresent: !!req.headers.get("x-vercel-oidc-token"),
        oidcEnvironmentPresent: !!process.env.VERCEL_OIDC_TOKEN,
      }),
    );
    return NextResponse.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : "処理を完了できませんでした。設定と接続をご確認ください。",
      },
      { status },
    );
  }
}
export const GET = handler;
export const POST = handler;
