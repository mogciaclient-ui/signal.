import type { SocialPlatform } from "./accounts";
export type ContentFormat = "image" | "carousel" | "video";
export const socialContent = {
  instagram: {
    name: "Instagram",
    metrics: ["reach", "views", "saved", "shares"],
    primaryMetric: "reach",
    rankingMetric: "saved",
    formats: ["image", "carousel", "video"] as ContentFormat[],
    defaultFormat: "image" as ContentFormat,
    formatLabels: {
      image: "フィード",
      carousel: "フィード",
      video: "リール",
    },
    focus: "保存して見返せる情報と、世界観が伝わるビジュアルを。",
    publishGuide:
      "表紙の伝わりやすさ・画像の順番・キャプションの導線を確認しましょう。",
    insightGuide:
      "リーチで届いた範囲、保存で見返す価値、シェアで広がりを確認します。",
    reviewGuide:
      "表紙・保存したくなる情報・プロフィールへの導線を、取得できた反応から見直します。",
    objective: "例：カルーセルで専門性を伝え、プロフィールからの相談を増やす",
    audience: "例：情報を保存して比較しながら、依頼先を探している店舗オーナー",
    pillars: "保存できるチェックリスト\n事例・制作の裏側\nよくある質問",
    cta: "例：保存して見返す／プロフィールのリンクから相談する",
    notes: "例：ブランドの色・表紙の見せ方・プロフィールへの誘導方法",
    captionLabel: "キャプション",
    captionPlaceholder:
      "最初の一文で関心を引き、役立つ情報と保存・プロフィールへの導線を。",
    aiRules:
      "Instagram向け。画像1枚・カルーセル・リールに対応。カルーセルは表紙の約束、役立つ情報、まとめとCTAの順。本文リンクをクリックできる導線として提案しない。保存・シェア・プロフィールへの誘導を目的に合わせて使い分ける。リールは冒頭のつかみ・展開・締めと撮影素材・字幕・ナレーションを具体化する。ストーリーズは計画の形式に含めない。",
    checkMetrics: [
      "reach",
      "views",
      "saved",
      "shares",
      "manual_profile_views",
      "manual_inquiries",
    ],
  },
  facebook: {
    name: "Facebook",
    metrics: ["reach", "views", "comments", "shares"],
    primaryMetric: "reach",
    rankingMetric: "shares",
    formats: ["image", "carousel", "video"] as ContentFormat[],
    defaultFormat: "image" as ContentFormat,
    formatLabels: {
      image: "画像付き投稿",
      carousel: "複数画像",
      video: "動画投稿",
    },
    focus: "ページの信頼を育て、会話と次の行動につなげる。",
    publishGuide:
      "冒頭の要点・案内の具体性・誘導先URLを確認しましょう。動画は内容と説明文の一致も確認します。",
    insightGuide:
      "リーチと表示、コメントとシェアからページ投稿への反応を確認します。リンククリックは現在自動取得していません。",
    reviewGuide:
      "説明の分かりやすさ・会話のきっかけ・リンク誘導を見直します。クリックや問い合わせは手動確認と区別します。",
    objective:
      "例：ページで事例とサービスを説明し、Webサイトからの相談につなげる",
    audience: "例：実績や担当者の考え方を確認し、取引先を比較している事業者",
    pillars:
      "事例と導入の経緯\nサービス・イベントの案内\n地域やお客様との取り組み",
    cta: "例：詳しい案内ページを開く／コメントで質問する",
    notes:
      "例：誘導先URL・開催日・対象地域・ページの語り口（未確定の情報は書かない）",
    captionLabel: "投稿本文",
    captionPlaceholder:
      "冒頭に要点を。具体的な説明・案内と、必要なら誘導先URLを記入。",
    aiRules:
      "Facebookページ向け。画像付き投稿、複数画像、動画を使い分ける。冒頭で要点を伝え、背景や具体例を説明し、必要なURLや問い合わせ導線を置く。会話や共有につながる自然な問いかけを検討する。Instagramのプロフィールリンク誘導を流用しない。入力にURLがなければ架空URLを作らない。テキストのみ投稿・広告配信はこのツールでは未対応。",
    checkMetrics: [
      "reach",
      "views",
      "likes",
      "comments",
      "shares",
      "manual_link_clicks",
      "manual_inquiries",
    ],
  },
  tiktok: {
    name: "TikTok",
    metrics: ["views", "likes", "comments", "shares"],
    primaryMetric: "views",
    rankingMetric: "views",
    formats: ["video", "carousel", "image"] as ContentFormat[],
    defaultFormat: "video" as ContentFormat,
    formatLabels: {
      image: "写真",
      carousel: "写真",
      video: "動画",
    },
    focus: "冒頭のつかみから、最後まで見たくなる一本へ。",
    publishGuide:
      "冒頭のつかみ・字幕・撮影素材を確認し、公開範囲・商用コンテンツ・同意設定を選びましょう。",
    insightGuide:
      "再生数・いいね・コメント・シェアから反応を比較します。視聴維持率・完了率は現在自動取得していません。",
    reviewGuide:
      "再生数と反応をもとに冒頭・構成・テーマの改善仮説を立てます。視聴維持率や完了率は手動確認なしに推測しません。",
    objective: "例：短い実演動画で認知を広げ、興味のある人からの反応を増やす",
    audience: "例：おすすめで初めて出会い、短時間で役立つヒントを知りたい人",
    pillars:
      "実演・ビフォーアフター\nよくある誤解をひとつ解説\n仕事の裏側・撮影できる場面",
    cta: "例：次に見たいテーマをコメントする／関連する人にシェアする",
    notes: "例：撮影できる素材・出演可否・尺の目安・字幕の雰囲気・商用開示",
    captionLabel: "動画・写真の説明文",
    captionPlaceholder:
      "動画の要点を短く補足し、関連するキーワードと自然な呼びかけを。",
    aiRules:
      "TikTok向け。基本はショート動画、画像なら写真スライド。動画案は最初の数秒のつかみ、展開、締め、カットごとの撮影素材・字幕・ナレーションを具体化する。写真スライドは1枚目の約束と最後までめくる理由を設計する。説明文は簡潔にして、動画の台本を説明文に貼り付けない。音楽の権利、AIラベル、商用開示、公開範囲を勝手に確定せず利用者の確認事項とする。視聴維持率・完了率・フォロー増を取得済みの指標として扱わない。",
    checkMetrics: [
      "views",
      "likes",
      "comments",
      "shares",
      "manual_watch_time",
      "manual_completion",
      "manual_inquiries",
    ],
  },
} satisfies Record<
  SocialPlatform,
  {
    name: string;
    metrics: string[];
    primaryMetric: string;
    rankingMetric: string;
    formats: ContentFormat[];
    defaultFormat: ContentFormat;
    formatLabels: Record<ContentFormat, string>;
    focus: string;
    publishGuide: string;
    insightGuide: string;
    reviewGuide: string;
    objective: string;
    audience: string;
    pillars: string;
    cta: string;
    notes: string;
    captionLabel: string;
    captionPlaceholder: string;
    aiRules: string;
    checkMetrics: string[];
  }
>;
export function contentFor(platform: SocialPlatform = "instagram") {
  return socialContent[platform];
}
export function formatLabel(platform: SocialPlatform, format: ContentFormat) {
  return socialContent[platform].formatLabels[format];
}
export const metricNames: Record<string, string> = {
  reach: "リーチ",
  views: "閲覧数",
  saved: "保存",
  shares: "シェア",
  likes: "いいね",
  comments: "コメント",
  manual_profile_views: "プロフィール閲覧（手動確認）",
  manual_inquiries: "問い合わせ（手動確認）",
  manual_link_clicks: "リンククリック（手動確認）",
  manual_watch_time: "視聴時間（手動確認）",
  manual_completion: "視聴完了率（手動確認）",
};
