import { AppError } from "./model";
import type { StrategySelections, StrategyPlan } from "./model";
import { contentFor, type ContentFormat } from "./social-content";
import type { SocialPlatform } from "./accounts";
export const selectionOptions = {
  goal: [
    "来店・予約を増やす",
    "知ってもらう",
    "常連・ファンを増やす",
    "問い合わせを増やす",
    "商品を買ってもらう",
    "採用につなげる",
    "イベントに集める",
  ],
  industry: [
    "飲食",
    "美容・サロン",
    "宿泊",
    "小売",
    "住宅・不動産",
    "士業・サービス",
    "医療・介護",
    "その他",
  ],
  ages: [
    "10代",
    "20代",
    "30代",
    "40代",
    "50代",
    "60代以上",
    "年代を限定しない",
  ],
  genders: ["女性", "男性", "性別を限定しない"],
  region: ["店舗の近く", "市区町村内", "県内", "全国"],
  stage: [
    "これから探す",
    "探している",
    "比較している",
    "すでに知っている",
    "利用したことがある",
  ],
  strengths: [
    "価格",
    "品質・こだわり",
    "雰囲気・空間",
    "人・スタッフ",
    "立地",
    "季節・限定",
    "専門性",
    "実績・口コミ",
  ],
  weeklyHours: ["1時間以内", "1〜3時間", "3〜5時間", "5時間以上"],
  team: ["自社で運用", "外部担当者と共同運用"],
  horizon: ["1か月", "3か月"],
  pace: ["無理なく", "ふつう", "積極的に"],
  assets: ["写真のみ", "動画も撮れる"],
  destination: [
    "予約ページ",
    "LINE",
    "ホームページ",
    "商品ページ",
    "採用ページ",
    "未設定",
  ],
  role: [
    "知ってもらう",
    "興味を持ってもらう",
    "比較・検討してもらう",
    "行動につなげる",
    "関係を深める",
  ],
  facebookUse: ["お知らせ", "イベント", "地域のつながり", "問い合わせ"],
  appearance: ["人が出演する", "手元だけ", "出演しない"],
  duration: ["15秒以内", "15〜60秒", "1分以上"],
  themes: [
    "よくある質問",
    "選ぶポイント",
    "使い方・実演",
    "仕事の裏側",
    "事例・取り組み",
    "商品・サービス紹介",
    "季節の案内",
    "イベント・お知らせ",
  ],
  events: [
    "季節の行事",
    "新商品・新サービス",
    "セール",
    "イベント",
    "休業日",
    "撮影日",
  ],
} as const;
export const keywordOptions: Record<string, string[]> = {
  飲食: ["ランチ", "ディナー", "カフェ", "レシピ", "仕込み"],
  "美容・サロン": [
    "ヘアケア",
    "スキンケア",
    "美容のコツ",
    "施術の流れ",
    "セルフケア",
  ],
  宿泊: ["旅行", "宿泊", "客室紹介", "観光", "ホテル"],
  小売: ["商品紹介", "使い方", "選び方", "新商品", "ギフト"],
  "住宅・不動産": ["家づくり", "物件紹介", "住まい", "間取り", "リフォーム"],
  "士業・サービス": [
    "仕事のコツ",
    "よくある質問",
    "業務改善",
    "サービス紹介",
    "専門家",
  ],
  "医療・介護": [
    "施設紹介",
    "スタッフ紹介",
    "日々の取り組み",
    "仕事の裏側",
    "利用の流れ",
  ],
  その他: ["使い方", "仕事の裏側", "よくある質問", "サービス紹介", "選び方"],
};
export function emptySelections(platform: SocialPlatform): StrategySelections {
  return {
    version: 1,
    goal: "",
    industry: "",
    ages: [],
    genders: [],
    region: "",
    stage: "",
    strengths: [],
    weeklyHours: "",
    team: "",
    horizon: "1か月",
    pace: "無理なく",
    formats: [contentFor(platform).defaultFormat],
    assets: platform === "tiktok" ? "動画も撮れる" : "写真のみ",
    destination: "未設定",
    role: "",
    facebookUse: "",
    appearance: "",
    duration: "",
    keywords: [],
    themes: [],
    events: [],
    supplement: "",
  };
}
function object(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new AppError(400, "選択内容の形式が正しくありません。");
  return v as Record<string, unknown>;
}
function one(v: unknown, options: readonly string[]) {
  if (typeof v !== "string" || (v !== "" && !options.includes(v)))
    throw new AppError(400, "選択肢にない値が含まれています。");
  return v;
}
function many(v: unknown, options: readonly string[], limit: number) {
  if (!Array.isArray(v) || v.length > limit || new Set(v).size !== v.length)
    throw new AppError(400, "選択数・重複を確認してください。");
  return v.map((x) => one(x, options)).filter(Boolean);
}
export function validateSelections(
  value: unknown,
  platform: SocialPlatform,
  month: string,
): StrategySelections {
  const v = object(value);
  if (v.version !== 1)
    throw new AppError(400, "選択式の方針を更新してください。");
  const s = emptySelections(platform);
  for (const key of [
    "goal",
    "industry",
    "region",
    "stage",
    "weeklyHours",
    "team",
    "horizon",
    "pace",
    "assets",
    "destination",
    "role",
    "facebookUse",
    "appearance",
    "duration",
  ] as const)
    s[key] = one(v[key], selectionOptions[key]);
  s.ages = many(v.ages, selectionOptions.ages, 7);
  s.genders = many(v.genders, selectionOptions.genders, 3);
  s.strengths = many(v.strengths, selectionOptions.strengths, 3);
  s.themes = many(v.themes, selectionOptions.themes, 6);
  if (
    (s.ages.includes("年代を限定しない") && s.ages.length > 1) ||
    (s.genders.includes("性別を限定しない") && s.genders.length > 1)
  )
    throw new AppError(400, "限定しない場合は他の対象を外してください。");
  s.formats = many(
    v.formats,
    contentFor(platform).formats,
    3,
  ) as ContentFormat[];
  if (
    platform !== "tiktok" &&
    s.assets === "写真のみ" &&
    s.formats.includes("video")
  )
    throw new AppError(
      400,
      "動画を使う場合は「動画も撮れる」を選んでください。",
    );
  s.keywords = many(v.keywords, keywordOptions[s.industry] || [], 3);
  if (
    platform !== "tiktok" &&
    (s.appearance || s.duration || s.keywords.length)
  )
    throw new AppError(400, "TikTok専用の選択内容が混在しています。");
  if (platform !== "facebook" && s.facebookUse)
    throw new AppError(400, "Facebook専用の選択内容が混在しています。");
  if (
    typeof v.supplement !== "string" ||
    v.supplement.length > 200 ||
    /[\r\n]/.test(v.supplement)
  )
    throw new AppError(400, "補足は200文字以内の1行で入力してください。");
  s.supplement = v.supplement.trim();
  if (!Array.isArray(v.events) || v.events.length > 12)
    throw new AppError(400, "今月の予定は12件までです。");
  const ids = new Set<string>();
  s.events = v.events.map((e) => {
    const event = object(e);
    if (
      typeof event.id !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(event.id) ||
      ids.has(event.id)
    )
      throw new AppError(400, "予定IDが正しくありません。");
    ids.add(event.id);
    if (
      typeof event.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(event.date) ||
      !event.date.startsWith(month + "-") ||
      !Number.isFinite(Date.parse(event.date)) ||
      new Date(event.date).toISOString().slice(0, 10) !== event.date
    )
      throw new AppError(400, "今月の予定日を確認してください。");
    return {
      id: event.id,
      date: event.date,
      kind: one(event.kind, selectionOptions.events),
    };
  });
  return s;
}
export function selectionBrief(s: StrategySelections) {
  return {
    objective: s.goal,
    audience: [...s.ages, ...s.genders, s.region, s.stage]
      .filter(Boolean)
      .join("・"),
    offer: [
      s.industry,
      s.strengths.length ? `強み：${s.strengths.join("・")}` : "",
    ]
      .filter(Boolean)
      .join(" / "),
    pillars: s.themes.slice(),
    cta:
      s.destination && s.destination !== "未設定"
        ? `${s.destination}へ案内し、${s.goal || "次の行動"}につなげる`
        : s.role,
    notes: [
      s.weeklyHours && `週の運用時間：${s.weeklyHours}`,
      s.team && `担当：${s.team}`,
      `方向性の期間：${s.horizon}（具体的な投稿枠は今月分）`,
      `運用ペース：${s.pace}`,
      s.formats.length && `使う形式：${s.formats.join("・")}`,
      s.assets && `素材：${s.assets}`,
      s.role && `SNSの役割：${s.role}`,
      s.facebookUse && `主な使い方：${s.facebookUse}`,
      s.appearance && `出演：${s.appearance}`,
      s.duration && `動画の長さ：${s.duration}`,
      s.keywords.length && `検索されたい言葉：${s.keywords.join("・")}`,
      ...s.events.map((e) => `${e.date}：${e.kind}`),
      s.supplement && `補足：${s.supplement}`,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
export function selectionReady(plan: StrategyPlan) {
  return !!(
    plan.objective.trim() &&
    plan.audience.trim() &&
    plan.offer.trim() &&
    plan.pillars.length &&
    (!plan.selections ||
      (plan.selections.industry &&
        plan.selections.strengths.length &&
        plan.selections.formats.length &&
        plan.selections.weeklyHours &&
        plan.selections.team))
  );
}
