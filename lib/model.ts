export type Role = "owner" | "editor" | "approver" | "viewer";
export type Status =
  | "draft"
  | "pending_approval"
  | "rejected"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed";
export type Actor = {
  subject: string;
  workspaceId: string;
  role: Role;
  system?: boolean;
};
export type Account = {
  id: string;
  username: string;
  externalId: string;
  pageId: string;
  pageName: string;
  status: string;
  scopes: string[];
  tokenEncrypted?: string;
  tokenExpiresAt: string | null;
  lastSyncedAt: string | null;
};
export type Media = {
  id: string;
  path: string;
  url?: string;
  mime: string;
  width: number;
  height: number;
};
export type Post = {
  id: string;
  accountId: string;
  title: string;
  caption: string;
  format: "image" | "carousel";
  status: Status;
  media: Media[];
  scheduledAt: string | null;
  publishedAt: string | null;
  externalId: string | null;
  permalink: string | null;
  version: number;
  approvedVersion: number | null;
  attempts: number;
  containerId: string | null;
  publishRequestedAt: string | null;
  lastError: string | null;
  updatedAt: string;
  source: "signal" | "external";
  leaseUntil: string | null;
};
export type Event = {
  id: string;
  postId: string;
  actor: string;
  kind: string;
  message: string;
  at: string;
};
export type Metric = {
  accountId: string;
  postId: string | null;
  key: string;
  period: "day" | "lifetime";
  measuredOn: string;
  value: number;
  capturedAt: string;
};
export type Run = {
  id: string;
  job: string;
  accountId: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
};
export type State = {
  workspace: { id: string; name: string; approvalRequired: boolean; strategies?: StrategyPlan[] };
  accounts: Account[];
  posts: Post[];
  events: Event[];
  metrics: Metric[];
  runs: Run[];
};
export type StrategySlot = {
  id: string;
  date: string;
  theme: string;
  title: string;
  format: "image" | "carousel";
  note: string;
};
export type StrategyPlan = {
  month: string;
  revision: number;
  objective: string;
  audience: string;
  offer: string;
  pillars: string[];
  monthlyPosts: number;
  cta: string;
  notes: string;
  slots: StrategySlot[];
  updatedAt: string | null;
  ai?: StrategyAI;
  aiRequests?: AIRequest[];
  aiResults?: AIResult[];
};
export type AIOperation = "strategy" | "rewrite" | "review";
export type AIRequest = { id: string; key: string; at: string; status: "running" | "success" | "failed"; operation: AIOperation; model: string; reservedUsd: number; actualUsd?: number; inputTokens?: number; outputTokens?: number };
export type AIResult = { accountId?: string | null; id: string; key: string; operation: AIOperation; model: string; generatedAt: string; variants?: StrategyVariant[]; text?: string; evidence: StrategyEvidence };
export type StrategyKind = "awareness" | "trust" | "inquiry";
export type StrategyIdea = {
  theme: string; title: string; purpose: string; points: string[];
  cta: string; format: "image" | "carousel";
};
export type StrategyVariant = {
  kind: StrategyKind; title: string; thesis: string; audienceProblem: string;
  why: string; expectedChange: string; uncertainties: string[];
  checks: { metric: "reach" | "views" | "saved" | "shares" | "manual_profile_views" | "manual_inquiries"; how: string; when: string }[];
  posts: StrategyIdea[];
};
export type StrategyEvidence = {
  basis: "hypothesis" | "limited_data" | "historical_reference";
  observedPosts: number; comparablePosts: number; spanDays: number;
  reference: { metric: "reach"; low: number; high: number; horizonDays: 7 } | null;
};
export type StrategyAI = {
  id: string; generatedAt: string; provider: "openai"; model: string;
  fingerprint: string; accountId: string | null;
  evidence: StrategyEvidence; variants: StrategyVariant[]; selected?: StrategyKind;
};
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const demo = () =>
  process.env.SIGNAL_DEMO === "1" && process.env.NODE_ENV !== "production";
export function assertRole(actor: Actor, roles: Role[]) {
  if (!actor.system && !roles.includes(actor.role))
    throw new AppError(403, "この操作を行う権限がありません。");
}
export function event(
  state: State,
  post: Post,
  actor: Actor,
  kind: string,
  message = "",
) {
  state.events.push({
    id: crypto.randomUUID(),
    postId: post.id,
    actor: actor.subject,
    kind,
    message,
    at: new Date().toISOString(),
  });
}
export function jstDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
export function upsertMetric(state: State, metric: Metric) {
  const index = state.metrics.findIndex(
    (m) =>
      m.accountId === metric.accountId &&
      m.postId === metric.postId &&
      m.key === metric.key &&
      m.period === metric.period &&
      m.measuredOn === metric.measuredOn,
  );
  if (index < 0) state.metrics.push(metric);
  else state.metrics[index] = metric;
}
export function getPost(state: State, id: string) {
  const post = state.posts.find((p) => p.id === id);
  if (!post) throw new AppError(404, "投稿が見つかりません。");
  return post;
}
