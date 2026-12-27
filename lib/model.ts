export type Role = "admin" | "owner" | "editor" | "approver" | "viewer" | "operator";
export type Status =
  | "draft"
  | "pending_approval"
  | "rejected"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed";
export type Actor = {
  roleCap?: Role;
  authAt?: string;
  subject: string;
  workspaceId: string;
  role: Role;
  system?: boolean;
};
export type Account = {
  commentCache?:{posts:Omit<import("./instagram-engagement").CommentPost,"proof">[];nextCursor?:string;capturedAt:string};
  siteTracking?:import("./site-tracking").SiteTracking;
  adsEvidence?:{from:string;to:string;currency:string;adAccountId:string;cpcLow:number;cpcHigh:number;clicks:number;spend:number;capturedAt:string};
  adsPlans?:import("./ads-plan").AdsPlan[];
  adsConnection?:{accountId:string;profileId:string;connectedAt:string;adAccountIds?:string[]};
  replacedBy?: string;
  platform?: "instagram" | "facebook" | "tiktok";
  provider?: "meta" | "zernio";
  zernio?: { accountId: string; profileId: string; loginMethod?: "instagram_login" | "facebook_login" };
  connectionCheck?: { checkedAt: string; status: "verified" | "attention" | "unavailable"; message: string; canPost?: boolean; canFetchAnalytics?: boolean };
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
  originalWidth?:number;
  removedAt?: string;
  studioPage?: string;
  id: string;
  path: string;
  url?: string;
  mime: string;
  width: number;
  height: number;
  duration?: number;
  size?: number;
};
export type Post = {
  reelCover?: Media;
  calendarOnly?:boolean;
  calendarRequestId?:string;
  contractEpoch?:string;
  productionMemoIntent?: {goal:string;keyMessage:string};
  productionMemo?: import("./production-memo").ProductionMemo;
  productionMemoJob?: import("./production-memo").MemoJob;
  shotChecks?: string[];
  planRef?:{month:string;slotId:string};
  classification?:{topic:string;purpose:string;source:"manual"|"ai";revision:number;at:string};
  placement?: "story";
  storyExpired?: boolean;
  deletedAt?: string;
  id: string;
  accountId: string;
  title: string;
  caption: string;
  approvalRequired?: boolean;
  operatorApprovalRequired?: boolean;
  campaignId?: string;
  studioDraft?: StudioDraft;
  videoScript?: string;
  format: "image" | "carousel" | "video";
  tiktok?: TikTokOptions;
  zernioPostId?: string;
  zernioKey?: string;
  zernioNextCheckAt?: string;
  zernioChecks?: number;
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
export type TikTokOptions = {
  privacy: string;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  commercial: "" | "none" | "brand_organic" | "brand_content";
  aiGenerated: boolean;
  previewConfirmed: boolean;
  consentGiven: boolean;
};
export type TikTokCreator = {
  creator: { nickname: string; canPostMore: boolean };
  privacyLevels: { value: string; label: string }[];
  commercialContentTypes: { value: string; label: string }[];
  postingLimits: {
    maxVideoDurationSec: number;
    interactionSettings: Record<
      string,
      {
        enabled: boolean;
        required: boolean;
        default: boolean;
        label: string;
      } | null
    >;
  };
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
  counts?:{imported:number;metrics:number;unavailable:number};
  source?: "manual" | "scheduled";
  id: string;
  job: string;
  accountId: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
};
export type State = {
  workspace: {
    id: string;
    name: string;
    approvalRequired: boolean;
    accountLimits?: Record<string,number|null>;
    accountLimitError?:string;
    strategies?: StrategyPlan[];
    profile?: import("./business-profile").BusinessProfile;
  };
  accounts: Account[];
  posts: Post[];
  events: Event[];
  metrics: Metric[];
  runs: Run[];
};
export type StrategyEvent = { id:string;date:string;kind:string;title?:string;timing?:"before"|"after" };
export type StrategySlot = {
  brief?: import("./production-memo").ProductionMemo;
  sourcePostId?:string;
  eventId?:string;
  time?:string;
  basis?:"placeholder"|"manual"|"event"|"carry"|"ai"|"published";
  carryFrom?:{month:string;slotId:string};
  id: string;
  date: string;
  theme: string;
  title: string;
  format: "image" | "carousel" | "video";
  note: string;
};
export type StrategySelections = {
  eventsEmpty?:boolean;
  audienceDetail?: string;
  version: 1;
  goal: string;
  industry: string;
  industryOther?: string;
  ages: string[];
  genders: string[];
  region: string;
  stage: string;
  strengths: string[];
  weeklyHours: string;
  team: string;
  horizon: string;
  pace: string;
  formats: ("image" | "carousel" | "video")[];
  assets: string;
  destination: string;
  role: string;
  facebookUse: string;
  appearance: string;
  duration: string;
  keywords: string[];
  themes: string[];
  events: StrategyEvent[];
  supplement: string;
};
export type StrategyHypothesis = {
  id: string;
  title: string;
  metric: string;
  criterion: string;
  dueDate: string;
  status: "planned" | "observing" | "supported" | "rejected" | "inconclusive";
  result: string;
  decision: "pending" | "continue" | "adjust" | "stop";
  basis: "hypothesis" | "manual" | "posts";
  referencePostIds: string[];
  updatedAt: string | null;
};
export type CreativeDirection = {
  status: "draft" | "pending" | "approved" | "changes_requested";
  approvedRevision?: number;
  message: string;
  actor: string;
  at: string;
};
export type Campaign = {
  design?: import("./brand-design").VisualDesign;
  referenceImage?: Media;
  planRef?: {month:string;slotId:string};
  profileSnapshot?: import("./business-profile").BusinessProfile;
  tone?: string;
  outline?: string;
  direction?: CreativeDirection;
  directionHistory?: (CreativeDirection & {revision:number})[];
  id: string;
  revision: number;
  month: string;
  sourceAccountId: string;
  title: string;
  objective: string;
  audience: string;
  facts: string;
  cta: string;
  targets: { accountId: string; format: Post["format"] }[];
  updatedAt: string;
};
export type ReviewAction = {
  id: string;
  title: string;
  decision: "continue" | "adjust" | "stop";
  metric: string;
  criterion: string;
};
export type MonthlyReview = {
  revision: number;
  summary: string;
  actions: ReviewAction[];
  sourceAIId?: string;
  updatedAt: string;
};
export type ReviewHandoff = {
  id: string;
  sourceMonth: string;
  reviewRevision: number;
  summary: string;
  actions: ReviewAction[];
  sourceAIId?: string;
  at: string;
};
export type StrategyPlan = {
  aiStale?:boolean;
  notificationReads?:Record<string,string[]>;
  deletedAt?:string;
  productionMemoJob?: import("./production-memo").MemoJob;
  generation?: import("./strategy-generation").StrategyGeneration;
  reportLedger?: true;
  reportSettings?: import("./monthly-reports").ReportSettings;
  monthlyReport?: import("./monthly-reports").MonthlyReport;
  purposes?:string[];
  voice?:{tone:string;avoid:string;cta:string;colors:string[]};
  conversion?:{action:string;target:number;actual:number|null};
  cadence?:{autoSchedule?:boolean;reminderHours?:number[];frequency:number|"daily";weekdays:number[];time:string};
  profileLedger?: true;
  profileSnapshot?: import("./business-profile").BusinessProfile;
  review?: MonthlyReview;
  reviewInputs?: ReviewHandoff[];
  campaigns?: Campaign[];
  selections?: StrategySelections;
  hypotheses?: StrategyHypothesis[];
  legacyBrief?: {
    objective: string;
    audience: string;
    offer: string;
    pillars: string[];
    cta: string;
    notes: string;
  };
  accountId?: string;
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
export type AIOperation = "strategy" | "rewrite" | "review" | "draft" | "image" | "profile" | "classify" | "ads" | "brief";
export type AIRequest = {
  id: string;
  key: string;
  at: string;
  status: "running" | "success" | "failed";
  operation: AIOperation;
  model: string;
  reservedUsd: number;
  actualUsd?: number;
  inputTokens?: number;
  outputTokens?: number;
};
export type StudioDraft = {
  design?: import("./brand-design").VisualDesign;
  id?: string;
  signature?: string;
  logo?: Media;
  sourceMonth?: string;
  sourceSlotId?: string;
  caption: string;
  videoScript?: string;
  slides: {
    headline: string;
    body: string;
    imagePrompt: string;
    background?: Media;
  }[];
};
export type AIResult = {
  analysisPostId?:string;
  accountId?: string | null;
  id: string;
  key: string;
  operation: AIOperation;
  model: string;
  generatedAt: string;
  variants?: StrategyVariant[];
  text?: string;
  draft?: StudioDraft;
  profileDraft?: Partial<import("./business-profile").ProfileData>;
  media?: Media;
  reviewActions?: ReviewAction[];
  evidence: StrategyEvidence;
};
export type StrategyKind = "awareness" | "trust" | "inquiry";
export type StrategyIdea = {
  theme: string;
  title: string;
  purpose: string;
  points: string[];
  cta: string;
  format: "image" | "carousel" | "video";
};
export type StrategyVariant = {
  recommended?:boolean;
  kind: StrategyKind;
  title: string;
  thesis: string;
  audienceProblem: string;
  why: string;
  expectedChange: string;
  uncertainties: string[];
  checks: {
    metric:
      | "reach"
      | "views"
      | "saved"
      | "shares"
      | "manual_profile_views"
      | "manual_inquiries"
      | "likes"
      | "comments"
      | "manual_link_clicks"
      | "manual_watch_time"
      | "manual_completion";
    how: string;
    when: string;
  }[];
  posts: StrategyIdea[];
};
export type StrategyEvidence = {
  basis: "hypothesis" | "limited_data" | "historical_reference";
  observedPosts: number;
  comparablePosts: number;
  spanDays: number;
  reference: {
    metric: "reach";
    low: number;
    high: number;
    horizonDays: 7;
  } | null;
};
export type StrategyAI = {
  id: string;
  generatedAt: string;
  provider: "openai";
  model: string;
  fingerprint: string;
  accountId: string | null;
  evidence: StrategyEvidence;
  variants: StrategyVariant[];
  selected?: StrategyKind;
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
  if (!actor.system && actor.role !== "admin" && !roles.includes(actor.role))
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

export function assertContentEditor(actor: Actor) {
  assertRole(actor, ["owner", "editor", "approver", "operator"]);
}
