import {regions} from "./audience-options";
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
    "サービス",
    "通信・IT",
    "BtoB",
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
  region: ["店舗の近く", "市区町村内", "県内", ...regions],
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
  "サービス": [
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
  previous?:StrategySelections,
): StrategySelections {
  const v = {...object(value)};
  if (v.industry === "士業・サービス") v.industry = "サービス";
  if (v.version !== 1)
    throw new AppError(400, "選択式の方針を更新してください。");
  const s = emptySelections(platform);
  if(v.eventsEmpty!==undefined){if(typeof v.eventsEmpty!=="boolean")throw new AppError(400,"イベントの表示設定を確認してください");s.eventsEmpty=v.eventsEmpty}
  if (v.audienceDetail !== undefined) { if(typeof v.audienceDetail !== "string" || v.audienceDetail.length > 500) throw new AppError(400,"届けたい相手は500文字以内で入力してください"); s.audienceDetail=v.audienceDetail.trim(); }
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
  if(s.goal==="採用につなげる"&&s.stage==="利用したことがある")s.stage="";
  s.ages = many(v.ages, selectionOptions.ages, 7);
  s.genders = many(v.genders, selectionOptions.genders, 3);
  const candidates = strategyCandidates(s.industry, s.goal);
  s.strengths = normalizeStrengths(many(v.strengths, [...new Set([...candidates.strengths,...selectionOptions.strengths,...companyStrengthCandidates(s.industry),...Object.keys(strengthAliases),...(previous?.strengths||[])])], 3));
  s.themes = normalizeThemes(many(v.themes, [...new Set([...candidates.themes,...selectionOptions.themes,...Object.keys(themeAliases),...(previous?.themes||[])])], 6));
  const other = v.industryOther ?? "";
  if (typeof other !== "string" || other.length > 100 || /[\r\n]/.test(other)) throw new AppError(400,"業種の補足は100文字以内の1行で入力してください。");
  if (s.industry === "その他") s.industryOther = other.trim();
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
    v.supplement.length > 1000
  )
    throw new AppError(400, "その他は1000文字以内で入力してください。");
  s.supplement = v.supplement.trim();
  if (!Array.isArray(v.events) || v.events.length > 31)
    throw new AppError(400, "イベントは31件までです。");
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
      (event.date !== "" && (!/^\d{4}-\d{2}-\d{2}$/.test(event.date) ||
      !Number.isFinite(Date.parse(event.date)) ||
      new Date(event.date).toISOString().slice(0, 10) !== event.date))
    )
      throw new AppError(400, "今月の予定日を確認してください。");
    return {
      id: event.id,
      date: event.date,
      kind: one(event.kind, selectionOptions.events),
      ...(event.title !== undefined ? {title:typeof event.title === "string" && event.title.length<=120 ? event.title.trim() : (()=>{throw new AppError(400,"イベント名は120文字以内で入力してください")})()} : {}),
      ...(event.timing !== undefined ? {timing:one(event.timing,["before","after"]) as "before"|"after"} : {}),
    };
  });
  return s;
}
export function selectionBrief(s: StrategySelections) {
  return {
    objective: s.goal,
    audience: [s.audienceDetail,...s.ages, ...s.genders, s.region, s.stage]
      .filter(Boolean)
      .join("・"),
    offer: [
      s.industry === "その他" ? s.industryOther || "その他" : s.industry === "士業・サービス" ? "サービス" : s.industry,
      s.strengths.length ? `強み：${s.strengths.join("・")}` : "",
    ]
      .filter(Boolean)
      .join(" / "),
    pillars: s.themes.slice(),
    cta:
      s.destination && s.destination !== "未設定"
        ? `${s.destination}へ案内する`
        : s.role,
    notes: [
      s.formats.length && `使う形式：${s.formats.join("・")}`,
      s.assets && `素材：${s.assets}`,

      s.facebookUse && `主な使い方：${s.facebookUse}`,
      s.appearance && `出演：${s.appearance}`,
      s.duration && `動画の長さ：${s.duration}`,
      s.keywords.length && `検索されたい言葉：${s.keywords.join("・")}`,
      ...s.events.filter(e=>e.date && e.kind).map((e) => `${e.date}：${e.title || e.kind}（${e.timing === "before" ? "事前案内" : "開催後の報告"}）`),
      s.supplement && `補足：${s.supplement}`,
    ]
      .filter(Boolean)
      .join("\n").slice(0,2000),
  };
}
export function selectionReady(plan: StrategyPlan) {
  return !!(
    plan.objective.trim() &&
    plan.audience.trim() &&
    plan.offer.trim() &&
    (!plan.selections ||
      (plan.selections.strengths.length &&
        plan.selections.formats.length &&
        (plan.selections.industry !== "その他" || plan.selections.industryOther?.trim())))
  );
}


const industryCandidates: Record<string,{strengths:string[];themes:string[]}> = {
 "飲食":{strengths:["味・食材へのこだわり","雰囲気・空間","接客","立地","季節・限定","価格"],themes:["メニュー紹介","仕込みの様子","食材のこだわり","店内の雰囲気","お客さまの声","季節の案内"]},
 "美容・サロン":{strengths:["施術技術","カウンセリング","仕上がり","人・スタッフ","通いやすさ","専門性"],themes:["施術事例","自宅でのケア","施術の流れ","スタッフ紹介","よくある質問","季節の悩み"]},
 "宿泊":{strengths:["客室・設備","食事","ロケーション","おもてなし","雰囲気・空間","季節・限定"],themes:["客室紹介","滞在プラン","周辺の観光","宿の食事","お客さまの声","季節の案内"]},
 "小売":{strengths:["品ぞろえ","品質・こだわり","使いやすさ","価格","限定商品","専門性"],themes:["商品紹介","使い方・実演","選ぶポイント","ギフトの提案","新商品","お客さまの声"]},
 "住宅・不動産":{strengths:["設計・提案力","施工品質","立地","相談のしやすさ","アフターサポート","実績・口コミ"],themes:["物件・施工事例","間取りの工夫","住まいの選び方","費用の考え方","相談の流れ","地域の紹介"]},
 "通信・IT":{strengths:["導入後のサポート","セキュリティへの配慮","運用負担の軽減","要件に合わせた設計","対応の早さ","専門性"],themes:["導入・改善事例","通信環境の見直し","セキュリティの基本","費用・運用の考え方","サポートの流れ","よくある質問"]},
 "BtoB":{strengths:["業界への理解","課題整理・提案力","継続支援","導入のしやすさ","専門性","実績・口コミ"],themes:["企業の課題と解決事例","導入までの流れ","比較・検討のポイント","担当者へのインタビュー","業界の基礎知識","問い合わせ前の疑問"]},
 "サービス":{strengths:["専門性","提案力","対応の早さ","相談のしやすさ","アフターサポート","実績・口コミ"],themes:["課題の解決事例","サービス紹介","選ぶポイント","依頼の流れ","よくある質問","仕事の裏側"]},
 "医療・介護":{strengths:["安心・安全への配慮","専門性","相談のしやすさ","人・スタッフ","地域との連携","設備・環境"],themes:["施設・設備紹介","日々の取り組み","スタッフ紹介","利用の流れ","よくある質問","地域との関わり"]},
};
const goalCandidates: Record<string,{strengths:string[];themes:string[]}> = {
 "来店・予約を増やす":{strengths:["予約のしやすさ","通いやすさ"],themes:["初めての利用ガイド","アクセス・予約方法"]},
 "知ってもらう":{strengths:["独自のこだわり","地域とのつながり"],themes:["ブランドの紹介","始めたきっかけ"]},
 "常連・ファンを増やす":{strengths:["継続サポート","人・スタッフ"],themes:["お客さまとの交流","こだわりの裏側"]},
 "問い合わせを増やす":{strengths:["課題解決力","相談のしやすさ"],themes:["相談事例","問い合わせ前の疑問"]},
 "商品を買ってもらう":{strengths:["使いやすさ","購入後のサポート"],themes:["使う場面の提案","購入の流れ"]},
 "採用につなげる":{strengths:["働く環境","成長の機会","チームの雰囲気"],themes:["社員の一日","社員インタビュー","研修・成長の機会","募集職種・応募方法"]},
 "イベントに集める":{strengths:["体験できること","参加しやすさ"],themes:["イベントの見どころ","参加方法・当日の流れ"]},
};
function rawStrategyCandidates(industry:string,goal:string){
 if(goal==="採用につなげる")return {strengths:["働く環境","成長の機会","チームの雰囲気","福利厚生・休暇制度","給与・評価の透明性","柔軟な働き方","教育・資格取得支援","社員同士の支え合い","地域で働ける安心感"],themes:["社員の一日","社員インタビュー","研修・成長の機会","募集職種・応募方法","福利厚生・休暇の使い方","入社前後のギャップ","職種別の仕事内容","社員のキャリア事例","チームの雰囲気","応募前の疑問","入社後のサポート"]};
 const base=industryCandidates[industry === "士業・サービス" ? "サービス" : industry] || {strengths:[...selectionOptions.strengths],themes:[...selectionOptions.themes]};
 const purpose=goalCandidates[goal]||{strengths:[],themes:[]};
 const extraStrengths=goal==="採用につなげる"?["福利厚生・休暇制度","給与・評価の透明性","柔軟な働き方","教育・資格取得支援","社員同士の支え合い","地域で働ける安心感"]:["要望に合わせた提案","料金・条件のわかりやすさ","利用前の不安への対応","継続利用のしやすさ","実際の成果・改善事例","作り手の想い","地域に根ざした対応"];
 const extraThemes=goal==="採用につなげる"?["福利厚生・休暇の使い方","入社前後のギャップ","職種別の仕事内容","社員のキャリア事例","チームの雰囲気","応募前の疑問","入社後のサポート"]:["利用前と利用後の変化","お客さまが選んだ理由","価格・プランの違い","実際の相談と対応","よくある失敗と対策","担当者・作り手の紹介","はじめての方向け案内","比較・検討のポイント"];
 return {strengths:[...new Set([...purpose.strengths,...base.strengths,...extraStrengths])],themes:[...new Set([...purpose.themes,...base.themes,...extraThemes])]};
}

export const strengthAliases:Record<string,string>={
 '地域に根ざした対応':'地域とのつながり','要望に合わせた提案':'提案力',
 '実際の成果・改善事例':'実績・口コミ','作り手の想い':'独自のこだわり',
};
export const normalizeStrengths=(values:string[])=>[...new Set(values.map(v=>strengthAliases[v]||v))];
export function companyStrengthCandidates(industry:string){
 const base=industryCandidates[industry === '士業・サービス'?'サービス':industry]?.strengths||[...selectionOptions.strengths];
 return normalizeStrengths([...base,'提案力','対応の早さ','料金・条件のわかりやすさ','利用前の不安への対応','継続利用のしやすさ','実績・口コミ','独自のこだわり','地域とのつながり']);
}

export const themeAliases:Record<string,string>={'初めての利用ガイド':'はじめての方向け案内','職場の雰囲気':'チームの雰囲気','研修・成長':'研修・成長の機会'};
export const normalizeThemes=(values:string[])=>[...new Set(values.map(v=>themeAliases[v]||v))];
export function strategyCandidates(industry:string,goal:string){const c=rawStrategyCandidates(industry,goal);return {strengths:companyStrengthCandidates(industry),themes:normalizeThemes(c.themes)}}
