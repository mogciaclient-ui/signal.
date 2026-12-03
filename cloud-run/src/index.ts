import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { FieldValue } from "firebase-admin/firestore";
import { config } from "./config.js";
import { auth, db } from "./firebase.js";
import {
  authorizationUrl,
  consumeOAuthState,
  createOAuthState,
  exchangeCode,
  fetchAccount,
  fetchPageContent,
  fetchPages,
  logExpectedPageDiagnostics,
  grantedPermissions,
  logTokenDiagnostics,
  MetaGraphError,
} from "./instagram/oauth.js";
import { unifiedAuthorizationUrl, exchangeUnifiedCode, unifiedAccounts } from "./instagram/unified.js";
import { publishImage } from "./instagram/publishing.js";
import { syncInstagram } from "./instagram/sync.js";
import { publishDuePosts } from "./scheduled.js";
import { deleteToken, readToken, saveToken } from "./tokens.js";
import { assertOwnedStoragePath, createInstagramMediaUrl } from "./media.js";
const app = express();
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", config.appUrl);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: "1mb" }));
type AuthedRequest = Request & {
  userId?: string;
  actorUserId?: string;
  reviewer?: boolean;
};
async function requireUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const header = req.header("authorization");
    if (!header?.startsWith("Bearer "))
      return res.status(401).json({ error: "Authentication required" });
    const decoded = await auth.verifyIdToken(header.slice(7));
    const reviewOwnerId = decoded.reviewOwnerId;
    req.actorUserId = decoded.uid;
    req.reviewer = typeof reviewOwnerId === "string";
    req.userId = decoded.uid;
    next();
  } catch {
    res.status(401).json({ error: "Authentication required" });
  }
}
async function accountForUser(userId: string) {
  const snapshot = await db
    .collection("socialAccounts")
    .where("userId", "==", userId)
    .where("platform", "==", "instagram")
    .limit(1)
    .get();
  if (snapshot.empty) throw new Error("Instagram account is not connected");
  return snapshot.docs[0];
}
app.get("/health", (_req, res) => res.json({ ok: true }));
app.get("/oauth/options", requireUser, (_req, res) => res.json({ unified: Boolean(config.unifiedConfigId) }));
app.get("/oauth/start", requireUser, async (req: AuthedRequest, res, next) => {
  try {
    const mode = req.query.mode === "unified" ? "unified" : "facebook";
    if (mode === "unified" && !config.unifiedConfigId) {
      return res.status(503).json({ error: "Instagram / Facebook login is not available yet." });
    }
    const state = await createOAuthState(req.userId!, mode);
    res.json({ url: mode === "unified" ? unifiedAuthorizationUrl(state) : authorizationUrl(state) });
  } catch (e) {
    next(e);
  }
});
app.get("/oauth/callback", async (req, res, next) => {
  try {
    if (typeof req.query.state !== "string") return res.status(400).send("Invalid OAuth callback");
    const { userId, mode } = await consumeOAuthState(req.query.state);
    if (typeof req.query.error === "string") {
      return res.redirect(`${config.appUrl}/settings/instagram?connection=cancelled`);
    }
    if (typeof req.query.code !== "string") return res.status(400).send("Invalid OAuth callback");
    if (mode === "unified") {
      const token = await exchangeUnifiedCode(req.query.code);
      const accounts = await unifiedAccounts(token.accessToken);
      if (!accounts.length) return res.redirect(`${config.appUrl}/settings/instagram?connection=no_accounts`);
      const tokenReference = await saveToken(`${userId}--facebook-review`, token.accessToken);
      await db.collection("facebookConnections").doc(userId).set({
        userId, mode, tokenReference, tokenExpiresAt: token.tokenExpiresAt,
        clientBusinessId: token.clientBusinessId,
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      return res.redirect(`${config.appUrl}/settings/instagram?connection=select`);
    }
    const token = await exchangeCode(req.query.code);
    const permissionStatus = await grantedPermissions(token.accessToken);
    if (permissionStatus.missing.length > 0) {
      const missing = encodeURIComponent(permissionStatus.missing.join(","));
      return res.redirect(
        `${config.appUrl}/review?facebook=permissions_required&missing=${missing}`,
      );
    }
    const tokenDiagnostics = await logTokenDiagnostics(token.accessToken);
    await logExpectedPageDiagnostics(token.accessToken);
    const pendingAccountId = `${userId}--facebook-review`;
    const tokenReference = await saveToken(pendingAccountId, token.accessToken);
    await db.collection("facebookConnections").doc(userId).set({
      userId,
      tokenReference,
      tokenExpiresAt:
        typeof tokenDiagnostics?.expires_at === "number" &&
        tokenDiagnostics.expires_at > 0
          ? tokenDiagnostics.expires_at * 1000
          : typeof tokenDiagnostics?.data_access_expires_at === "number" &&
              tokenDiagnostics.data_access_expires_at > 0
            ? tokenDiagnostics.data_access_expires_at * 1000
            : token.expiresIn > 0
              ? Date.now() + token.expiresIn * 1000
              : null,
      selectedPageId: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    res.redirect(`${config.appUrl}/review?facebook=connected`);
  } catch (e) {
    next(e);
  }
});

async function pendingFacebookConnection(userId: string, mode: "facebook" | "unified" = "facebook") {
  const snapshot = await db.collection("facebookConnections").doc(userId).get();
  const data = snapshot.data();
  if (!snapshot.exists || !data?.tokenReference) {
    throw new Error("Facebook Login is required");
  }
  if ((data.mode || "facebook") !== mode) throw new Error("Please restart the selected connection method");
  if (
    typeof data.tokenExpiresAt === "number" &&
    data.tokenExpiresAt > 0 &&
    data.tokenExpiresAt <= Date.now()
  ) {
    throw new Error("Facebook Login has expired. Please connect again");
  }
  const accountId = `${userId}--facebook-review`;
  return {
    ref: snapshot.ref,
    data,
    accountId,
    userToken: await readToken(accountId, data.tokenReference),
  };
}

function sendFacebookError(
  res: Response,
  error: unknown,
  fallbackMessage: string,
) {
  if (
    (error instanceof MetaGraphError && error.code === 190) ||
    (error instanceof Error && error.message.startsWith("Facebook Login has expired"))
  ) {
    return res.status(401).json({
      error: "Facebook connection has expired. Please reconnect Facebook.",
    });
  }
  return res.status(500).json({ error: fallbackMessage });
}

app.get("/unified/accounts", requireUser, async (req: AuthedRequest, res, next) => {
  try {
    const pending = await pendingFacebookConnection(req.userId!, "unified");
    res.json({ accounts: await unifiedAccounts(pending.userToken) });
  } catch (error) { next(error); }
});

app.post("/unified/connect", requireUser, async (req: AuthedRequest, res, next) => {
  try {
    const userId = req.userId!;
    const accountId = typeof req.body?.accountId === "string" ? req.body.accountId : "";
    const pending = await pendingFacebookConnection(userId, "unified");
    // Validate the selection against Meta, never trust an ID supplied by the browser.
    const account = (await unifiedAccounts(pending.userToken)).find(item => item.id === accountId);
    if (!account) return res.status(400).json({ error: "Select an Instagram account shared during login." });
    const existing = await db.collection("socialAccounts").where("userId", "==", userId).where("platform", "==", "instagram").get();
    if (existing.docs.some(doc => doc.data().platformAccountId !== account.id)) {
      return res.status(409).json({ error: "A different Instagram account is already connected. Disconnect it before switching accounts." });
    }
    const socialAccountId = `${userId}--${account.id}`;
    const tokenReference = await saveToken(socialAccountId, pending.userToken);
    await db.collection("socialAccounts").doc(socialAccountId).set({
      userId, platform: "instagram", platformAccountId: account.id, username: account.username,
      loginMethod: "unified", tokenType: "business_integration_system_user",
      clientBusinessId: pending.data.clientBusinessId, facebookPageId: null, facebookPageName: null,
      tokenReference, tokenExpiresAt: pending.data.tokenExpiresAt,
      connectionStatus: "connected", connectedAt: FieldValue.serverTimestamp(),
      createdAt: existing.empty ? FieldValue.serverTimestamp() : existing.docs[0].data().createdAt || FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    await deleteToken(pending.accountId, pending.data.tokenReference);
    await pending.ref.delete();
    res.json({ instagram: account });
  } catch (error) { next(error); }
});

app.get("/facebook/pages", requireUser, async (req: AuthedRequest, res) => {
  try {
    const pending = await pendingFacebookConnection(req.userId!);
    const pages = await fetchPages(pending.userToken);
    res.json({ pages: pages.map(({ id, name }) => ({ id, name })) });
  } catch (error) {
    console.error("facebook_pages_failed", error);
    sendFacebookError(res, error, "Failed to load Facebook Pages");
  }
});

app.post("/facebook/page/select", requireUser, async (req: AuthedRequest, res) => {
  try {
    const pageId = typeof req.body?.pageId === "string" ? req.body.pageId : "";
    if (!pageId) return res.status(400).json({ error: "A Facebook Page must be selected" });
    const pending = await pendingFacebookConnection(req.userId!);
    const pages = await fetchPages(pending.userToken);
    const page = pages.find((candidate) => candidate.id === pageId);
    if (!page) return res.status(404).json({ error: "The selected Facebook Page was not found" });
    await pending.ref.set(
      { selectedPageId: page.id, selectedPageName: page.name, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    res.json({ page: { id: page.id, name: page.name } });
  } catch (error) {
    console.error("facebook_page_selection_failed", error);
    sendFacebookError(res, error, "Failed to select the Facebook Page");
  }
});

app.get("/facebook/page/content", requireUser, async (req: AuthedRequest, res) => {
  try {
    const pending = await pendingFacebookConnection(req.userId!);
    if (typeof pending.data.selectedPageId !== "string") {
      return res.status(400).json({ error: "Select a Facebook Page before loading content" });
    }
    const pages = await fetchPages(pending.userToken);
    const page = pages.find((candidate) => candidate.id === pending.data.selectedPageId);
    if (!page) return res.status(404).json({ error: "The selected Facebook Page was not found" });
    res.json({
      page: { id: page.id, name: page.name },
      content: await fetchPageContent(page),
      graphApiVersion: config.apiVersion,
    });
  } catch (error) {
    console.error("facebook_page_content_failed", error);
    sendFacebookError(res, error, "Failed to load Facebook Page content");
  }
});

app.post("/facebook/connect-instagram", requireUser, async (req: AuthedRequest, res) => {
  try {
    const userId = req.userId!;
    const pending = await pendingFacebookConnection(userId);
    if (typeof pending.data.selectedPageId !== "string") {
      return res.status(400).json({ error: "Select a Facebook Page before continuing" });
    }
    const { account, pageId, pageName, pageAccessToken } = await fetchAccount(
      pending.userToken,
      pending.data.selectedPageId,
    );
    const socialAccountId = `${userId}--${account.id}`;
    const tokenReference = await saveToken(socialAccountId, pageAccessToken);
    await db
      .collection("socialAccounts")
      .doc(socialAccountId)
      .set(
        {
          userId,
          platform: "instagram",
          platformAccountId: account.id,
          loginMethod: "facebook",
          tokenType: "page",
          clientBusinessId: null,
          facebookPageId: pageId,
          facebookPageName: pageName,
          username: account.username,
          accountType: account.account_type || "BUSINESS",
          connectionStatus: "connected",
          tokenReference,
          tokenExpiresAt: pending.data.tokenExpiresAt,
          connectedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          lastSyncedAt: null,
        },
        { merge: true },
      );
    await deleteToken(pending.accountId, pending.data.tokenReference);
    await pending.ref.delete();
    res.json({
      page: { id: pageId, name: pageName },
      instagram: { id: account.id, username: account.username },
    });
  } catch (error) {
    console.error("instagram_connection_failed", error);
    sendFacebookError(
      res,
      error,
      "Failed to connect the Instagram professional account for this Facebook Page",
    );
  }
});
app.post("/sync", requireUser, async (req: AuthedRequest, res, next) => {
  try {
    const doc = await accountForUser(req.userId!);
    const account = doc.data();
    res.json(
      await syncInstagram(
        req.userId!,
        doc.id,
        account.platformAccountId,
        await readToken(doc.id, account.tokenReference),
      ),
    );
  } catch (e) {
    next(e);
  }
});
app.post("/publish", requireUser, async (req: AuthedRequest, res, next) => {
  try {
    const { storagePath, caption = "" } = req.body as {
      storagePath?: string;
      caption?: string;
    };
    if (!storagePath)
      return res.status(400).json({ error: "A post image is required" });
    assertOwnedStoragePath(req.userId!, storagePath);
    const doc = await accountForUser(req.userId!);
    const account = doc.data();
    const imageUrl = await createInstagramMediaUrl(storagePath);
    const result = await publishImage(
      account.platformAccountId,
      imageUrl,
      caption,
      await readToken(doc.id, account.tokenReference),
    );
    res.json({ status: "published", platformPostId: result.id });
  } catch (e) {
    next(e);
  }
});
app.post("/scheduled", requireUser, async (req: AuthedRequest, res, next) => {
  try {
    const {
      storagePath,
      caption = "",
      scheduledAt,
    } = req.body as {
      storagePath?: string;
      caption?: string;
      scheduledAt?: string;
    };
    if (!storagePath || !scheduledAt || Number.isNaN(Date.parse(scheduledAt)))
      return res.status(400).json({ error: "An image and a valid publish date are required" });
    if (Date.parse(scheduledAt) <= Date.now())
      return res
        .status(400)
        .json({ error: "The publish date must be in the future" });
    assertOwnedStoragePath(req.userId!, storagePath);
    const account = await accountForUser(req.userId!);
    const ref = await db.collection("scheduledPosts").add({
      userId: req.userId,
      platform: "instagram",
      socialAccountId: account.id,
      mediaType: "IMAGE",
      storagePath,
      caption,
      scheduledAt: new Date(scheduledAt),
      status: "scheduled",
      publishAttempts: 0,
      platformPostId: null,
      lastError: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      publishedAt: null,
    });
    res.status(201).json({ id: ref.id, status: "scheduled" });
  } catch (e) {
    next(e);
  }
});
async function deleteOwnedDocuments(collectionName: string, userId: string) {
  while (true) {
    const snapshot = await db
      .collection(collectionName)
      .where("userId", "==", userId)
      .limit(400)
      .get();
    if (snapshot.empty) return;
    const batch = db.batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    if (snapshot.size < 400) return;
  }
}
async function deletePendingFacebookToken(userId: string) {
  const snapshot = await db.collection("facebookConnections").doc(userId).get();
  const reference = snapshot.data()?.tokenReference;
  if (typeof reference === "string") {
    await deleteToken(`${userId}--facebook-review`, reference);
  }
}
app.post("/account/disconnect", requireUser, async (req: AuthedRequest, res, next) => {
  try {
    const userId = req.userId!;
    const accounts = await db
      .collection("socialAccounts")
      .where("userId", "==", userId)
      .get();
    await deletePendingFacebookToken(userId);
    for (const account of accounts.docs) {
      const reference = account.data().tokenReference;
      if (typeof reference === "string") await deleteToken(account.id, reference);
    }
    await Promise.all(
      ["socialInsights", "socialPosts", "scheduledPosts", "oauthStates", "facebookConnections", "socialAccounts"].map(
        (name) => deleteOwnedDocuments(name, userId),
      ),
    );
    res.json({ status: "disconnected" });
  } catch (e) {
    next(e);
  }
});
app.post("/account/delete", requireUser, async (req: AuthedRequest, res, next) => {
  try {
    if (req.reviewer || req.actorUserId !== req.userId) {
      return res.status(403).json({ error: "Reviewer accounts cannot delete owner data." });
    }
    const userId = req.userId!;
    const accounts = await db
      .collection("socialAccounts")
      .where("userId", "==", userId)
      .get();
    await deletePendingFacebookToken(userId);
    for (const account of accounts.docs) {
      const reference = account.data().tokenReference;
      if (typeof reference === "string") await deleteToken(account.id, reference);
    }
    await Promise.all(
      ["socialInsights", "socialPosts", "scheduledPosts", "oauthStates", "facebookConnections", "socialAccounts", "users"].map(
        (name) => deleteOwnedDocuments(name, userId),
      ),
    );
    await auth.deleteUser(userId);
    res.json({ status: "deleted" });
  } catch (e) {
    next(e);
  }
});
app.post("/scheduled/run", async (req, res, next) => {
  try {
    const header = req.header("authorization");
    if (!header?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Authentication required" });
    }
    const { OAuth2Client } = await import("google-auth-library");
    const ticket = await new OAuth2Client().verifyIdToken({
      idToken: header.slice(7),
      audience: config.cloudRunUrl,
    });
    if (ticket.getPayload()?.email !== config.schedulerServiceAccountEmail) {
      return res.status(403).json({ error: "Forbidden" });
    }
    res.json(await publishDuePosts());
  } catch (e) {
    next(e);
  }
});
app.use(
  async (error: unknown, req: Request, res: Response, _next: NextFunction) => {
    void _next;
    const message = error instanceof Error ? error.message : "Unexpected error";
    const safeMessage = message.replace(
      /\bEAA[A-Za-z0-9._-]+\b/g,
      "[REDACTED_TOKEN]",
    );
    console.error(
      JSON.stringify({
        event: "request_failed",
        endpoint: req.path,
        errorName: error instanceof Error ? error.name : "UNKNOWN",
        message: safeMessage,
      }),
    );
    await db
      .collection("errorLogs")
      .add({
        service: "instagram-worker",
        endpoint: req.path,
        errorCode: error instanceof Error ? error.name : "UNKNOWN",
        errorType: "server",
        requestId: req.header("x-cloud-trace-context")?.split("/")[0] || null,
        timestamp: FieldValue.serverTimestamp(),
      })
      .catch(() => undefined);
    res.status(500).json({
      error: "The Instagram request failed. Please try again later.",
      detail: process.env.NODE_ENV === "production" ? undefined : safeMessage,
    });
  },
);
app.listen(config.port, () =>
  console.log(`Signal Instagram worker listening on ${config.port}`),
);
