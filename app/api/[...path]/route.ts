import {requestMemo,runMemo,memoJob,publicMemoJob,editMemo} from "../../../lib/production-memo-job";
import {displayError} from "../../../lib/display-error";
import {deliveryContext,searchAdGeo,prepareAdDelivery,changeAdDelivery,inspectAdDelivery} from '../../../lib/ads-delivery';
import {startAdsManageConnect} from '../../../lib/ads-connect';
import {tiktokAccountInsights} from "../../../lib/tiktok-account-insights";
import {addPostPlan} from "../../../lib/quick-post-plan";
import {dispatchDailySync,dispatchWorkspaceSync,syncDay} from "../../../lib/daily-sync";
import {verifyJobRequest} from "../../../lib/auth";
import {instagramAccountInsights} from "../../../lib/instagram-account-insights";
import {zernioRequest as accountInsightsRequest} from "../../../lib/zernio";
import {saveSiteTracking,startTrackingTest,trackingAccount,trackingCapability,publicTracking} from "../../../lib/site-tracking";
import {requireRecentAuthentication,RecentAuthenticationRequired} from "../../../lib/recent-auth";
import {publishingReminders} from "../../../lib/planned-publishing";
import {generateAdsAdvice} from "../../../lib/ads-advice";
import {observedAdCosts} from "../../../lib/ads-evidence";
import {saveAdsPlan} from "../../../lib/ads-plan";
import {startAdsConnect,finishAdsConnect} from "../../../lib/ads-connect";
import {publicStrategy,publicPlanResult} from "../../../lib/public-strategy";
import {reviewNotifications} from "../../../lib/review-flow";
import {socialUrl} from "../../../lib/social-routing";
import {prepareMonthlyReports} from "../../../lib/monthly-report-job";
import {dashboardData} from "../../../lib/dashboard";
import {requestGeneration,runGeneration} from "../../../lib/strategy-generation";
import {enqueueGeneration} from "../../../lib/jobs";
import {jstDay} from "../../../lib/model";
import {createMonthlyReport,updateMonthlyReport,visibleReports,reportSettings,saveReportSettings,requireReportManager} from "../../../lib/monthly-reports";
import {deleteDraft} from "../../../lib/delete-draft";
import {cleanupMedia} from "../../../lib/media-retention";
import {downloadMedia} from "../../../lib/media-download";
import {ContractStopped,assertWorkspaceContract} from '../../../lib/kagimo-contract';
import { classifyPost, classifyPosts } from "../../../lib/post-classification";
import { saveProfile } from "../../../lib/business-profile";
import { importWebsite } from "../../../lib/website-profile";
import { reviewDirection } from "../../../lib/creative-direction";
import { sessionVerificationError } from "../../../lib/session-errors";
import {kagimoCallback} from "../../../lib/kagimo-native";
import {hasKagimoSession,readKagimoSession,kagimoEnabled,startKagimo,logoutKagimo} from "../../../lib/kagimo";
import {scopedKagimoAccess} from "../../../lib/kagimo-policy";
import { checkConnection } from "../../../lib/connection-health";
import { setApprovalPolicy } from "../../../lib/workspace-policy";
import { startSocialConnect, finishSocialConnect, connectPlatform } from "../../../lib/social-connect";
import { deletePublishedPost } from "../../../lib/delete-post";
import {
  accessFor,
  registeredOperators,
  noticeFor,
  manageNotice,
  workspaceOperators,
  requireAssigned,
} from "../../../lib/operators";
import { saveMonthlyReview, handoffReview } from "../../../lib/review-handoff";
import { campaigns, saveCampaign, expandCampaign } from "../../../lib/campaigns";
import {
  commentPosts,
  commentThread,
  replyComment,
  adAccounts,
  adCampaigns,
  adReport,
} from "../../../lib/instagram-engagement";
import { tiktokCreator } from "../../../lib/zernio";
import { accountPlatform, publishingAvailable, zernioAccount } from "../../../lib/accounts";
import {
  importZernioAccounts,
  listZernioAccounts,
  zernioConfigured,
} from "../../../lib/zernio";
import { runtimeFailure } from "../../../lib/runtime-errors";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  saveMedia,
  mediaUrl,
  mediaBytes,
  videoUploadStart,
  completeVideo,
  saveLocalVideo,
  maxVideoBytes,
} from "../../../lib/media";
import { generateImage } from "../../../lib/ai-image";
import {
  actor,
  adminAuth,
  jobActor,
  originCheck,
  sessionSubject,
} from "../../../lib/auth";
import {
  AppError,
  assertRole,
  assertContentEditor,
  demo,
} from "../../../lib/model";
import { withState } from "../../../lib/store";
import { saveDraft, transition } from "../../../lib/workflow";
import { deleteStrategy, saveStrategy } from "../../../lib/strategy";
import { generateAI, selectAI, aiUsage } from "../../../lib/ai";
import { aiConfiguration } from "../../../lib/ai-provider";
import { enqueue, runPublish, runSync } from "../../../lib/jobs";
import { signedMedia } from "../../../lib/platform";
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
        kagimoEnabled:kagimoEnabled(),
        firebase: {
          apiKey: process.env["NEXT_PUBLIC_" + "FIREBASE_API_KEY"],
          authDomain: process.env["NEXT_PUBLIC_" + "FIREBASE_AUTH_DOMAIN"],
          projectId: process.env["NEXT_PUBLIC_" + "FIREBASE_PROJECT_ID"],
        },
      });
    if(route==='logout'&&req.method==='POST'){
      originCheck(req);
      await logoutKagimo();
      return NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}});
    }
    if (process.env.SIGNAL_MAINTENANCE === "1")
      throw new AppError(
        503,
        "データ移行中です。しばらくしてから再度お試しください。",
      );
    if(route==='kagimo/start'&&req.method==='GET')return NextResponse.redirect(await startKagimo());
    if(route==='kagimo/callback'&&req.method==='GET')return kagimoCallback(req);
    if(route==='kagimo/logout'&&req.method==='POST'){originCheck(req);await logoutKagimo();return NextResponse.redirect(new URL('/kagimo',process.env.APP_URL||req.url),303);}
    if (route === "session" && req.method === "POST") {
      originCheck(req);
      const body = await req.json();
      let decoded;
      try { decoded = await adminAuth().verifyIdToken(body.idToken); }
      catch(error) { throw sessionVerificationError(error); }
      const access = await accessFor(decoded.sub);
      if (!access.workspaces.length && !access.operator)
        throw new AppError(403, "このアカウントの会社登録がまだありません。管理者に連絡してください。");
      const jar = await cookies();
      await logoutKagimo();
      jar.set("signal-session", body.idToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
      });
      const preferred = jar.get("signal-workspace")?.value;
      const workspace =
        access.workspaces.find((w) => w.id === preferred) ||
        access.workspaces[0];
      if(workspace)await assertWorkspaceContract(workspace.id);
      if (workspace)
        jar.set("signal-workspace", workspace.id, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
        });
      else jar.delete("signal-workspace");
      return NextResponse.json({ ok: true });
    }
    if (parts[0] === "jobs") {
      if(parts[1] === "sync-all") {
        await verifyJobRequest(req);
        if(req.method !== "POST")throw new AppError(405,"POSTが必要です。");
        const query=new URL(req.url).searchParams;
        return NextResponse.json(await dispatchDailySync(query.get("after"),syncDay(query.get("day"))));
      }
      const a = await jobActor(req);
      if (req.method !== "POST") throw new AppError(405, "POSTが必要です。");
      if(parts[1] === "sync-workspace") {
        const result=await dispatchWorkspaceSync(a,syncDay(new URL(req.url).searchParams.get("day")));
        const mediaCleanup=result.queued ? await cleanupMedia(a) : null;
        const reports=result.queued && jstDay().endsWith("-01") ? await prepareMonthlyReports(a) : null;
        return NextResponse.json({...result,mediaCleanup,reports});
      }
      if(parts[1] === "sync-account" && parts[2]) {
        const active=await withState(a,false,s=>s.accounts.some(x=>x.id===parts[2]&&x.status==="connected"&&!x.replacedBy&&publishingAvailable(x)));
        if(!active)return NextResponse.json({skipped:true});
        return NextResponse.json(await runSync(a,parts[2]));
      }
      if (parts[1] === "publish" && parts[2])
        return NextResponse.json(await runPublish(a, parts[2]));
      if(parts[1]==="production-memo"&&parts[2])return NextResponse.json(await runMemo(a,parts[2]));
      if(parts[1]==="strategy"&&parts[2])return NextResponse.json(await runGeneration(a,parts[2]));
      if(parts[1]==="reports")return NextResponse.json(await prepareMonthlyReports(a));
      if(parts[1]==="media-cleanup")return NextResponse.json(await cleanupMedia(a));
      if (parts[1] === "sync") {
        const accounts = await withState(a, false, (s) =>
          s.accounts
            .filter((x) => x.status === "connected" && publishingAvailable(x))
            .map((x) => x.id),
        );
        const results = [];
        for (const id of accounts) {
          try {
            results.push({ status: "fulfilled", value: await runSync(a, id) });
          } catch {
            results.push({ status: "rejected", accountId: id });
          }
        }
        const mediaCleanup=await cleanupMedia(a);
        const reports=jstDay().endsWith("-01")?await prepareMonthlyReports(a):null;
        return NextResponse.json({ results,mediaCleanup,reports });
      }
      if (parts[1] === "dispatch") {
        const posts = await withState(a, false, (s) =>
          s.posts
            .filter(
              (p) =>
                p.status === "scheduled" ||
                (p.status === "publishing" &&
                  zernioAccount(s.accounts.find((a) => a.id === p.accountId))),
            )
            .filter(
              (p) =>
                !p.zernioNextCheckAt ||
                Date.parse(p.zernioNextCheckAt) <= Date.now(),
            ),
        );
        const results = await Promise.allSettled(
          posts.map((p) =>
            enqueue(
              a.workspaceId,
              p.id,
              p.version,
              Date.parse(p.scheduledAt || "") > Date.now()
                ? p.scheduledAt!
                : new Date(Date.now() + 1000).toISOString(),
            ),
          ),
        );
        return NextResponse.json({
          checked: posts.length,
          failed: results.filter((x) => x.status === "rejected").length,
        });
      }
      throw new AppError(404, "ジョブが見つかりません。");
    }
    if (route === "access") {
      const subject = await sessionSubject(),
        access = await pilotAccess(subject);
      if (!access.workspaces.length && !access.operator)
        throw new AppError(403, "このアカウントの会社登録がまだありません。管理者に連絡してください。");
      const current = (await cookies()).get("signal-workspace")?.value;
      return NextResponse.json({
        ...access,
        selectedWorkspaceId:
          access.workspaces.find((w) => w.id === current)?.id ||
          access.workspaces[0]?.id ||
          null,
        needsWorkspaceSelection: !access.workspaces.some(
          (w) => w.id === current,
        ),
      });
    }
    if (route === "workspaces/select" && req.method === "POST") {
      originCheck(req);
      const subject = await sessionSubject(),
        access = await pilotAccess(subject);
      const id = requireAssigned(access, (await req.json()).workspaceId);
      (await cookies()).set("signal-workspace", id, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
      });
      return NextResponse.json({ ok: true });
    }
    if(route.startsWith('operator/')&&await hasKagimoSession()&&!(await pilotAccess(await sessionSubject())).admin){
      throw new AppError(403,'このログインは選択した会社専用です。全社管理には別途ログインしてください');
    }
    if (route === "operator/notice" && req.method === "POST") {
      originCheck(req);
      const subject = await sessionSubject(),
        input = await req.json();
      if (!input || typeof input !== "object" || Array.isArray(input))
        throw new AppError(400, "お知らせの形式を確認してください。");
      return NextResponse.json({ notice: await manageNotice(subject, input) });
    }
    if(route==="ads/callback"&&req.method==="GET") {const subject=await sessionSubject(),jar=await cookies();let destination=new URL("/instagram/ads?adsConnection=failed",process.env.APP_URL||url.origin);try{const result=await finishAdsConnect(subject,url,jar.get("signal-ads-connect")?.value,undefined,await hasKagimoSession()?(await readKagimoSession()).workspaces:undefined);jar.set("signal-workspace",result.workspaceId,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/"});destination=new URL(`/${result.platform}/ads?${new URLSearchParams({account:result.accountId,adsConnection:result.status})}`,process.env.APP_URL||url.origin);}catch{/* Never display provider errors or callback credentials. */}finally{jar.delete("signal-ads-connect")}return NextResponse.redirect(destination);}
    if (route === "connections/callback" && req.method === "GET") {
      const subject = await sessionSubject();
      const jar = await cookies();
      try {
        const result = await finishSocialConnect(subject, url, jar.get("signal-connect")?.value);
        jar.set("signal-workspace", result.workspaceId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
        return NextResponse.redirect(new URL(`/${result.platform}/settings?connection=${result.status}`, process.env.APP_URL || url.origin));
      } catch {
        const platform = ["instagram","facebook","tiktok"].includes(url.searchParams.get("signal_platform") || "") ? url.searchParams.get("signal_platform") : "instagram";
        return NextResponse.redirect(new URL(`/${platform}/settings?connection=failed`, process.env.APP_URL || url.origin));
      } finally { jar.delete("signal-connect"); }
    }
    if (route === "operator/registry" && req.method === "GET") return NextResponse.json({ operators: await registeredOperators(await sessionSubject()) });
    const a = await actor();
    if (req.method === "POST") originCheck(req);
    if(['disconnect','oauth/start','oauth/connect','connections/start'].includes(route)){try{requireRecentAuthentication(a)}catch(error){if(error instanceof RecentAuthenticationRequired&&req.method==='GET')return NextResponse.redirect(new URL('/',process.env.APP_URL||url.origin));throw error;}}
    if(route==='site-tracking-settings'&&req.method==='GET'){
      return NextResponse.json(await withState(a,false,s=>{const c=trackingAccount(s,url.searchParams.get('accountId')).siteTracking;const canManage=['admin','owner','operator'].includes(a.role);const app=new URL(process.env.APP_URL||url.origin);return {config:c?publicTracking(c):null,canManage,local:process.env.NODE_ENV!=='production',scriptUrl:c&&canManage?new URL(`/api/site-tracking/script?site=${encodeURIComponent(trackingCapability(a.workspaceId,String(url.searchParams.get('accountId')),c))}`,app).href:null};}));
    }
    if(route==='site-tracking-settings'&&req.method==='POST'){const body=await req.json();if(!body||typeof body!=='object'||Array.isArray(body))throw new AppError(400,'設定内容を確認してください');await withState(a,true,s=>saveSiteTracking(s,a,body,process.env.NODE_ENV!=='production'));return NextResponse.json({saved:true});}
    if(route==='site-tracking-test'&&req.method==='POST'){const body=await req.json();return NextResponse.json(await withState(a,true,s=>{const test=startTrackingTest(s,a,body.accountId);const c=trackingAccount(s,body.accountId).siteTracking!;const cap=trackingCapability(a.workspaceId,String(body.accountId),c);return {...test,websiteUrl:`${c.origin}/#signal_test=${test.challenge}`,previewUrl:process.env.NODE_ENV!=='production'?`/api/site-tracking/preview?site=${encodeURIComponent(cap)}&challenge=${test.challenge}#signal_test=${test.challenge}`:null};}));}
    if(route==='ads/delivery'&&req.method==='POST'){
      const body=await req.json();if(!body||typeof body!=='object'||Array.isArray(body))throw new AppError(400,'広告の操作を確認してください');
      if(body.action==='inspect')return NextResponse.json({delivery:await inspectAdDelivery(a,body)});
      if(body.action==='context')return NextResponse.json(await deliveryContext(a,body));
      if(body.action==='search')return NextResponse.json(await searchAdGeo(a,body));
      if(body.action==='prepare')return NextResponse.json({delivery:await prepareAdDelivery(a,body)});
      return NextResponse.json({delivery:await changeAdDelivery(a,body)});
    }
    if(route==='ads/connect-manage'&&req.method==='POST'){
      requireRecentAuthentication(a);const result=await startAdsManageConnect(a,(await req.json()).accountId,process.env.APP_URL||url.origin);
      (await cookies()).set('signal-ads-connect',result.nonce,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:600});
      return NextResponse.json({authUrl:result.authUrl});
    }
    if(route==="instagram/ads-ai"&&req.method==="POST"){const result=await generateAdsAdvice(a,await req.json());return NextResponse.json({...result,plan:{...result.plan,...(result.plan.cover?{cover:{...result.plan.cover,url:await mediaUrl(result.plan.cover.path)}}:{})}});}
    if(route==="instagram/ads-evidence"&&req.method==="POST"){
      const body=await req.json();await withState(a,false,()=>assertContentEditor(a));
      const rows=[];let cursor: string|undefined;let report;let pages=0;
      do{report=await adReport(a,{...body,cursor});rows.push(...report.rows);cursor=report.nextCursor||undefined;if(++pages>=10&&cursor)throw new AppError(400,"対象が多いため期間を短くしてください");}while(cursor);
      if(report.account.currency!=="JPY")throw new AppError(400,"円建ての広告アカウントを選択してください");
      const evidence={...observedAdCosts(rows),from:report.range.from,to:report.range.to,currency:report.account.currency,adAccountId:report.account.id,capturedAt:new Date().toISOString()};
      await withState(a,true,s=>{assertContentEditor(a);const account=s.accounts.find(x=>x.id===body.accountId&&!x.replacedBy);if(!account)throw new AppError(404,"アカウントが見つかりません");account.adsEvidence=evidence});return NextResponse.json({evidence});
    }
    if(route==="instagram/ads-plan"&&req.method==="POST"){const body=await req.json();if(!body||typeof body!=="object"||Array.isArray(body))throw new AppError(400,"入力内容を確認してください");const plan=await withState(a,true,s=>saveAdsPlan(s,a,body));return NextResponse.json({plan:{...plan,...(plan.cover?{cover:{...plan.cover,url:await mediaUrl(plan.cover.path)}}:{})}});}
    if(route==="instagram/ads-connect"&&req.method==="POST"){requireRecentAuthentication(a);const result=await startAdsConnect(a,(await req.json()).accountId,process.env.APP_URL||url.origin);(await cookies()).set("signal-ads-connect",result.nonce,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/",maxAge:600});return NextResponse.json({authUrl:result.authUrl});}
    if (route.startsWith("instagram/") && req.method === "POST") {
      const input = await req.json();
      if (!input || typeof input !== "object" || Array.isArray(input))
        throw new AppError(400, "入力形式が不正です。");
      const operations = {
        "instagram/comments": commentPosts,
        "instagram/thread": commentThread,
        "instagram/reply": replyComment,
        "instagram/ad-accounts": adAccounts,
        "instagram/ad-campaigns": adCampaigns,
        "instagram/ad-report": adReport,
      };
      const operation = operations[route as keyof typeof operations];
      if (!operation) throw new AppError(404, "機能が見つかりません。");
      return NextResponse.json(await operation(a, input));
    }
    if (route === "tiktok/creator" && req.method === "POST") {
      const b = await req.json();
      const account = await withState(a, false, (s) => {
        assertRole(a, ["owner", "editor", "approver", "operator"]);
        const found = s.accounts.find((x) => x.id === b.accountId);
        if (!found || found.platform !== "tiktok")
          throw new AppError(404, "TikTokの接続がありません。");
        return found;
      });
      return NextResponse.json(
        await tiktokCreator(a, account, b.video === true),
      );
    }
    if (route === "connections/check" && req.method === "POST") return NextResponse.json({ check: await checkConnection(a,(await req.json()).accountId) });
    if (route === "connections/start" && req.method === "POST") {
      const body = await req.json();
      const result = await startSocialConnect(a, body.platform, process.env.APP_URL || url.origin, undefined, body.accountId, body.instagramMethod, body.replace===true);
      (await cookies()).set("signal-connect", result.nonce, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
      return NextResponse.json({ authUrl: result.authUrl });
    }
    if (route === "integrations/zernio" && req.method === "POST") {
      await withState(a, false, () => assertRole(a, ["owner","operator","editor","approver"]));
      const input = await req.json();
      const platform = input.platform === undefined ? undefined : connectPlatform(input.platform);
      const accounts = (await listZernioAccounts(a)).filter(account => !platform || account.platform === platform);
      return NextResponse.json(
        await withState(a, true, (s) => importZernioAccounts(s, a, accounts.filter(remote=>s.accounts.some(account=>!account.replacedBy && account.zernio?.accountId===remote._id)))),
      );
    }
    if(parts[0]==="posts"&&parts[2]==="reaction"&&parts.length===3&&req.method==="POST") {const target=await withState(a,false,s=>s.posts.find(p=>p.id===parts[1]&&!p.deletedAt&&p.status==="published"&&p.publishedAt));if(!target)throw new AppError(404,"公開済みの投稿を選んでください");return NextResponse.json(publicPlanResult(await generateAI(a,{operation:"review",analysisPostId:target.id,accountId:target.accountId,month:jstDay(new Date(target.publishedAt!)).slice(0,7)})));}
    if (route === "posts/classification" && req.method === "POST") {const body=await req.json();return NextResponse.json({classification:await withState(a,true,s=>classifyPost(s,a,body))})}
    if (route === "posts/classify" && req.method === "POST") return NextResponse.json(await classifyPosts(a,await req.json()));
    if (route === "profile" && req.method === "POST") {
      const body=await req.json();
      if(!body || typeof body!=="object" || Array.isArray(body)) throw new AppError(400,"プロフィールの形式を確認してください");
      return NextResponse.json({profile:await withState(a,true,s=>saveProfile(s,a,body))});
    }
    if (route === "profile/website" && req.method === "POST") {
      const body=await req.json();
      if(!body || typeof body!=="object" || Array.isArray(body)) throw new AppError(400,"HPのURLを確認してください");
      return NextResponse.json(await importWebsite(a,body));
    }
    if (route === "ai/config")
      return NextResponse.json(
        await withState(a, false, (s) => ({
          ...aiConfiguration(),
          usage: aiUsage(s),
        })),
      );
    if (route === "ai/generate" && req.method === "POST") {
      const b = await req.json();
      if (!b || typeof b !== "object" || Array.isArray(b))
        throw new AppError(400, "入力形式が正しくありません。");
      const result = await generateAI(a, b);
      if ("stale" in result && result.stale)
        return NextResponse.json(
          { error: "生成中に計画が変更されました。再読み込みしてください。" },
          { status: 409 },
        );
      return NextResponse.json(publicPlanResult(result));
    }
    if (route === "ai/image" && req.method === "POST") {
      const b = await req.json();
      if (!b || typeof b !== "object" || Array.isArray(b))
        throw new AppError(400, "入力形式が正しくありません。");
      return NextResponse.json(await generateImage(a, b));
    }
    if (route === "ai/select" && req.method === "POST") {
      const b = await req.json();
      if (!b || typeof b !== "object")
        throw new AppError(400, "入力形式が正しくありません。");
      return NextResponse.json({
        plan: publicStrategy(await withState(a, true, (s) => selectAI(s, a, b))),
      });
    }
    if (route === "oauth/start") {
      if (demo()) throw new AppError(400, "デモではFacebookに接続しません。");
      return NextResponse.redirect(await startOAuth(a, url.searchParams.get("accountId") || undefined,url.searchParams.get("replaceId")||undefined));
    }
    if (route === "oauth/callback") {
      await finishOAuth(a, url);
      return NextResponse.redirect(new URL("/instagram/settings?selectPage=1", url));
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
    if (
      route === "workspace/operators" &&
      ["GET", "POST"].includes(req.method)
    ) {
      return NextResponse.json({
        operators: await workspaceOperators(
          a,
          req.method === "POST" ? await req.json() : undefined,
        ),
      });
    }
    if(route==="notifications"&&req.method==="GET")return NextResponse.json(await withState(a,false,s=>{const plans=s.workspace.strategies||[];const jobs=plans.flatMap(p=>p.generation?.status==="complete"?[{id:p.generation.id,label:"AIの3案ができました",title:p.month,url:socialUrl(accountPlatform(s.accounts.find(x=>x.id===p.accountId)),`/strategy?month=${p.month}`,p.accountId)}]:[]);const reports=["admin","operator"].includes(a.role)?plans.flatMap(p=>p.monthlyReport?.status==="review"?[{id:p.monthlyReport.id,label:"月次レポートができました",title:p.month,url:socialUrl(accountPlatform(s.accounts.find(x=>x.id===p.accountId)),"/review",p.accountId)}]:[]):[];return {items:[...([...plans,...s.posts].flatMap(p=>p.productionMemoJob?.status==="complete"?[{id:p.productionMemoJob.id,label:"制作メモができました",title:p.productionMemoJob.month,url:socialUrl(accountPlatform(s.accounts.find(a=>a.id===p.productionMemoJob!.accountId)),"id" in p?`/studio/new?edit=${p.id}`:`/strategy?month=${p.productionMemoJob.month}`,p.productionMemoJob.accountId)}]:[])),...publishingReminders(s).map(r=>({...r,url:socialUrl(accountPlatform(s.accounts.find(a=>a.id===r.accountId)),r.url,r.accountId)})),...reports,...jobs,...reviewNotifications(s)].slice(0,30),pending:[...plans,...s.posts].some(p=>p.productionMemoJob&&["queued","running"].includes(p.productionMemoJob.status))||plans.some(p=>p.generation&&["queued","running"].includes(p.generation.status))};}));
    if(['instagram/account-insights','tiktok/account-insights'].includes(route)&&req.method==='GET'){
      const account=await withState(a,false,s=>s.accounts.find(x=>x.id===url.searchParams.get('accountId')));
      if(!account)throw new AppError(404,'接続が見つかりません');
      return NextResponse.json(await (route.startsWith('tiktok/')?tiktokAccountInsights:instagramAccountInsights)(account,url.searchParams.get('month')||'',route=>accountInsightsRequest(a,account,route)));
    }
    if(route==="dashboard"&&req.method==="GET")return NextResponse.json(await withState(a,false,s=>dashboardData(s,a,url.searchParams.get("accountId")||"")));
    if(route==="production-memo/edit"&&req.method==="POST"){const input=await req.json();return NextResponse.json(publicPlanResult(await withState(a,true,s=>editMemo(s,a,input))));}
    if(route==="ai/production-memo"&&req.method==="POST"){
      const input=await req.json();if(!aiConfiguration().ready)throw new AppError(503,"制作メモを作成できません。運営に接続設定の確認を依頼してください");
      const result=await withState(a,true,s=>requestMemo(s,a,input));
      try{await enqueueGeneration(a.workspaceId,result.job.id,"production-memo");}catch{await withState(a,true,s=>{const j=memoJob(s,result.job.id);if(j){j.status="failed";j.error="制作メモの処理を開始できませんでした";const r=s.workspace.strategies?.flatMap(p=>p.aiRequests||[]).find(r=>r.id===j.requestId);if(r){r.status="failed";r.actualUsd=0}}});throw new AppError(503,"制作メモの処理を開始できませんでした");}
      if(demo())void runMemo({...a,system:true},result.job.id).catch(()=>{});
      return NextResponse.json({job:publicMemoJob(result.job),post:result.post?{...result.post,productionMemoJob:undefined}:undefined});
    }
    if(route==="ai/production-memo"&&req.method==="GET")return NextResponse.json(await withState(a,false,s=>{const j=memoJob(s,url.searchParams.get("job")||"");if(!j)throw new AppError(404,"制作メモの処理が見つかりません");const p=s.workspace.strategies?.find(p=>p.productionMemoJob?.id===j.id),post=s.posts.find(p=>p.productionMemoJob?.id===j.id);return {job:publicMemoJob(j),plan:p?publicStrategy(p):undefined,post:post?{...post,productionMemoJob:undefined}:undefined};}));
    if(route==="ai/strategy-job"&&req.method==="POST") {
      const input=await req.json();const job=await withState(a,true,s=>requestGeneration(s,a,input));
      try {await enqueueGeneration(a.workspaceId,job.id);}catch{await withState(a,true,s=>{const current=s.workspace.strategies?.map(p=>p.generation).find(j=>j?.id===job.id);if(current&&current.status==="queued"){current.status="failed";current.percent=100;current.error="生成処理を開始できませんでした。しばらくして再実行してください"}});throw new AppError(503,"生成処理を開始できませんでした");}
      if(demo())void runGeneration({...a,system:true},job.id).catch(()=>{});
      return NextResponse.json({job});
    }
    if(route==="ai/strategy-job"&&req.method==="GET")return NextResponse.json(await withState(a,false,s=>{const plan=s.workspace.strategies?.find(p=>p.accountId===url.searchParams.get("accountId")&&p.month===url.searchParams.get("month"));const safe=plan?publicStrategy(plan):undefined;return {job:plan?.generation?{...plan.generation,actor:undefined}:null,plan:safe};}));
    if(parts[0]==="reports") {
      if(route==="reports/settings") {
        const body=req.method==="POST"?await req.json():null;
        return NextResponse.json({settings:await withState(a,!!body,s=>{requireReportManager(a);return body?saveReportSettings(s,a,body):reportSettings(s)})});
      }
      if(route==="reports/handoff"&&req.method==="POST"){const input=await req.json();return NextResponse.json(await withState(a,true,s=>{requireReportManager(a);const plan=s.workspace.strategies?.find(p=>p.accountId===input.accountId&&p.month===input.month);const report=plan?.monthlyReport;if(!report||report.status==="review"||report.revision!==input.revision||!plan?.review||plan.review.summary!==report.nextActions)throw new AppError(409,"確認済みのレポートを読み込み直してください");const target=new Date(Date.UTC(Number(report.month.slice(0,4)),Number(report.month.slice(5)),1)).toISOString().slice(0,7);const next=s.workspace.strategies?.find(p=>p.accountId===report.accountId&&p.month===target);return publicPlanResult(handoffReview(s,a,{month:report.month,accountId:report.accountId,reviewRevision:plan.review.revision,actionIds:plan.review.actions.map(action=>action.id),targetRevision:next?.revision||0}));}));}
      if(req.method==="GET"&&route==="reports")return NextResponse.json(await withState(a,false,s=>({reports:visibleReports(s,a,url.searchParams.get("accountId")||"")})));
      if(req.method==="POST"&&["reports/create","reports/update"].includes(route)) {const body=await req.json();return NextResponse.json({report:await withState(a,true,s=>route==="reports/create"?createMonthlyReport(s,a,body.accountId,body.month):updateMonthlyReport(s,a,body))});}
      throw new AppError(405,"この操作は利用できません");
    }
    if (route === "state") {
      const state = await withState(a, false, (s) => structuredClone(s));
      for(const p of state.posts)if(p.productionMemoJob)p.productionMemoJob={...p.productionMemoJob,prompt:"",targets:[],actor:{subject:"",role:"viewer"},requestId:""};
      // Report drafts, recipients and forecast visibility are server-owned.
      state.workspace.strategies=(state.workspace.strategies||[]).filter(p=>!p.reportLedger).map(publicStrategy);
      const media = [...state.accounts.flatMap(a=>(a.adsPlans||[]).flatMap(p=>p.cover?[p.cover]:[])),...state.posts.flatMap(p=>[...p.media,...(p.reelCover?[p.reelCover]:[]),...(p.studioDraft?.logo?[p.studioDraft.logo]:[]),...(p.studioDraft?.slides.flatMap(s=>s.background?[s.background]:[])||[])]),...(state.workspace.strategies||[]).flatMap(p=>(p.campaigns||[]).flatMap(c=>c.referenceImage?[c.referenceImage]:[]))];
      const paths=[...new Set(media.filter(m=>!m.removedAt&&m.path.startsWith(`workspaces/${a.workspaceId}/`)).map(m=>m.path))];
      const urls=new Map(await Promise.all(paths.map(async path=>[path,demo()?`/api/media/${path.split("/").at(-1)?.replace(/\.(jpg|mp4)$/i,"")}${path.endsWith(".mp4")?"?type=video":""}`:await mediaUrl(path)] as const)));
      for(const m of media)if(urls.has(m.path))m.url=urls.get(m.path);
      return NextResponse.json({
        ...state,
        announcement: await noticeFor(a.workspaceId),
        accounts: state.accounts.map(({ tokenEncrypted, ...safe }) => {
          void tokenEncrypted;
          delete safe.siteTracking;
          return safe;
        }),
        zernioReady: ["admin","owner","operator","editor","approver"].includes(a.role) && zernioConfigured(a),
        role: a.role,
        demo: demo(),
      });
    }
    if (
      (route === "upload/start" || route === "upload/complete") &&
      req.method === "POST"
    ) {
      const body = await req.json();
      await withState(a, false, (s) => {
        assertContentEditor(a);
        if (!publishingAvailable(s.accounts.find((x) => x.id === body.accountId)))
          throw new AppError(400, "動画の投稿先を選択してください。");
      });
      return NextResponse.json(
        route === "upload/start"
          ? await videoUploadStart(a, body.size)
          : await completeVideo(a, body.id, body),
      );
    }
    if (["upload","ads/upload"].includes(route) && req.method === "POST") {
      await withState(a, false, () => assertContentEditor(a));
      const form = await req.formData();
      const file = form.get("file");
      if (
        file instanceof File &&
        file.type === "video/mp4" &&
        file.size <= maxVideoBytes
      ) {
        await withState(a, false, (s) => {
          if (
            !publishingAvailable(
              s.accounts.find((x) => x.id === form.get("accountId")),
            )
          )
            throw new AppError(400, "動画の投稿先を選択してください。");
        });
        return NextResponse.json(
          await saveLocalVideo(a, Buffer.from(await file.arrayBuffer()), {
            width: form.get("width"),
            height: form.get("height"),
            duration: form.get("duration"),
          }),
        );
      }
      if (
        !(file instanceof File) ||
        file.size > 8 * 1024 * 1024 ||
        !["image/jpeg", "image/png"].includes(file.type)
      )
        throw new AppError(
          400,
          "8MB以内のJPEGまたはPNG画像を選択してください。",
        );
      return NextResponse.json(
        await saveMedia(a, Buffer.from(await file.arrayBuffer()), ["story","reel-cover"].includes(String(form.get("placement"))) || await withState(a,false,s=>accountPlatform(s.accounts.find(x=>x.id===form.get("accountId"))) === "tiktok")),
      );
    }
    if(parts[0]==="posts"&&parts[2]==="media"&&parts[4]==="download"&&parts.length===5&&req.method==="GET"){
      const media=await withState(a,false,s=>downloadMedia(s,a,parts[1],parts[3]));
      const filename=`signal-${media.path.split("/").at(-1)}`;
      if(!demo()){
        const [downloadUrl]=await (await import("../../../lib/platform")).storage().file(media.path).getSignedUrl({version:"v4",action:"read",expires:Date.now()+5*60000,responseDisposition:`attachment; filename="${filename}"`});
        return new Response(null,{status:302,headers:{Location:downloadUrl,"Cache-Control":"private, no-store"}});
      }
      return new Response(new Uint8Array(await mediaBytes(a,media.id,media.mime==="video/mp4")),{headers:{"Content-Type":media.mime,"Content-Disposition":`attachment; filename="${filename}"`,"Cache-Control":"private, no-store"}});
    }
    if (parts[0] === "media" && req.method === "GET") {
      await withState(a, false, () => undefined);
      if (!/^[a-f\d-]{36}$/i.test(parts[1] || ""))
        throw new AppError(400, "メディアIDが正しくありません。");
      const video = url.searchParams.get("type") === "video";
      if (video && !demo())
        return NextResponse.redirect(
          await signedMedia(`workspaces/${a.workspaceId}/${parts[1]}.mp4`),
        );
      return new Response(
        new Uint8Array(await mediaBytes(a, parts[1] || "", video)),
        {
          headers: {
            "Content-Type": video ? "video/mp4" : "image/jpeg",
            "Cache-Control": "private, no-store",
          },
        },
      );
    }
    if(parts[0]==="posts"&&parts[2]==="delete-draft"&&parts.length===3&&req.method==="POST"){
      const body=await req.json();return NextResponse.json(await withState(a,true,s=>deleteDraft(s,a,parts[1],body.version)));
    }
    if(route === "posts/plan" && req.method === "POST"){
      const body=await req.json();
      if(!body||typeof body!=="object"||Array.isArray(body))throw new AppError(400,"投稿予定を確認してください");
      return NextResponse.json({post:await withState(a,true,s=>addPostPlan(s,a,body))});
    }
    if (route === "posts" && req.method === "POST") {
      const b = await req.json();
      const post = await withState(a, true, (s) => {
        const p = saveDraft(s, a, b, b.version);
        if (b.action) {
          if (!["submit", "schedule"].includes(b.action))
            throw new AppError(400, "保存時の操作が不正です。");
          transition(s, a, p.id, b.action, p.version, b.message);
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
    if (parts[0] === "posts" && parts[1] && parts[2] === "delete" && parts.length === 3 && req.method === "POST") {
      const body = await req.json();
      return NextResponse.json(await deletePublishedPost(a, parts[1], body.version, body.confirmed));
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
      await withState(a, false, () => assertContentEditor(a));
      const id = (await req.json()).accountId;
      const account = await withState(a, false, (s) =>
        s.accounts.find((x) => x.id === id),
      );
      if (demo() && !zernioAccount(account))
        return NextResponse.json({
          message: "サンプルデータです。実際のInstagramには接続しません。",
        });
      return NextResponse.json(await runSync(a, id));
    }
    if (
      (route === "campaigns" || route === "campaigns/expand" || route === "campaigns/direction") &&
      req.method === "POST"
    ) {
      const body = await req.json();
      if (!body || typeof body !== "object" || Array.isArray(body))
        throw new AppError(400, "企画の形式が正しくありません。");
      if (route === "campaigns/direction") return NextResponse.json({campaign:await withState(a,true,s=>{
        const campaign = campaigns(s).find(c=>c.id===body.id);
        if (!campaign) throw new AppError(404,"ラフが見つかりません。");
        return reviewDirection(campaign,a,body.revision,body.action,body.message);
      })});
      if (route === "campaigns/expand")
        return NextResponse.json(await expandCampaign(a, body));
      return NextResponse.json({
        campaign: await withState(a, true, (s) => saveCampaign(s, a, body)),
      });
    }
    if (
      (route === "review/save" || route === "review/handoff") &&
      req.method === "POST"
    ) {
      const body = await req.json();
      if (!body || typeof body !== "object" || Array.isArray(body))
        throw new AppError(400, "振り返りの形式が正しくありません。");
      return NextResponse.json(
        await withState(a, true, (s) =>
          route === "review/save"
            ? { review: saveMonthlyReview(s, a, body) }
            : publicPlanResult(handoffReview(s, a, body)),
        ),
      );
    }
    if(route==="strategy/delete"&&req.method==="POST"){
      const input=await req.json();
      if(!input||typeof input!=="object"||Array.isArray(input))throw new AppError(400,"削除する計画を確認してください。");
      await withState(a,true,s=>deleteStrategy(s,a,input));
      return NextResponse.json({ok:true});
    }
    if (route === "strategy" && req.method === "POST") {
      const body = await req.json();
      if (!body || typeof body !== "object" || Array.isArray(body))
        throw new AppError(400, "計画の形式が正しくありません。");
      const plan = await withState(a, true, (s) => saveStrategy(s, a, body));
      return NextResponse.json({ plan:publicStrategy(plan) });
    }
    if(route==="workspace/name"&&req.method==="POST") {const body=await req.json();await withState(a,true,s=>{assertRole(a,["owner","operator"]);if(body.previousName!==s.workspace.name)throw new AppError(409,"名前が更新されています。読み込み直してください");if(typeof body.name!=="string"||!body.name.trim()||body.name.length>120)throw new AppError(400,"名前を120文字以内で入力してください");s.workspace.name=body.name.trim();});return NextResponse.json({ok:true});}
    if (route === "workspace" && req.method === "POST") {
      const b = await req.json();
      await withState(a, true, (s) => {
        setApprovalPolicy(s,a,b.approvalRequired);
      });
      return NextResponse.json({ ok: true });
    }
    if (route === "disconnect" && req.method === "POST") {
      const b = await req.json();
      await withState(a, true, (s) => {
        assertRole(a, ["owner","operator"]);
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
    if(error instanceof ContractStopped&&new URL(req.url).pathname.startsWith('/api/jobs/')){console.info(JSON.stringify({event:'contract_job_skipped',workspace:new URL(req.url).searchParams.get('workspace')}));return NextResponse.json({skipped:true,reason:'contract_stopped'});}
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
        ...(error instanceof RecentAuthenticationRequired?{code:error.code}:{}),
        error:
          error instanceof AppError
            ? displayError(error.message)
            : "処理を完了できませんでした。設定と接続をご確認ください。",
      },
      { status },
    );
  }
}
export const GET = handler;
export const POST = handler;

async function pilotAccess(subject:string){
 const access=await accessFor(subject);if(!await hasKagimoSession())return access;
 const session=await readKagimoSession();
 return scopedKagimoAccess(access,session.workspaces);
}
