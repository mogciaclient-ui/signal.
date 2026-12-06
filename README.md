# Signal.

ルートの1つのNext.jsアプリです。`/`がログイン、`/dashboard`がToday、`/strategy`・`/studio/posts`・`/insight`が各ツールです。設定はルートの`.env.local`を使用します。

# Signal. — first implementation

This is an independent Next.js application. It does not alter the v1 production service. On 2026-12-04 the user explicitly authorized reusing the existing @mogcia connection for staging; the dedicated bootstrap job verified the account and stored a KMS-encrypted copy in the staging DB. Its source-secret access was removed after import. The approved Facebook Page connection remains the only supported login flow. The earlier Unified Login experiment is not imported.

## Preview

```sh
cd /path/to/signal
npm ci
SIGNAL_DEMO=1 npm run dev -- --webpack
```

Open http://127.0.0.1:3100 . Demo mode is visibly marked, stores isolated sample data under `.local/`, and never calls Meta to publish. Demo mode is disabled when NODE_ENV=production. The development server binds to loopback only; do not expose the demo server publicly. `.local/` contains local test uploads and is excluded from Git and the container.

## Implemented

- Reference sidebar, supplied logo, white/black/orange palette, square controls, Noto Sans JP / Space Grotesk, responsive layouts.
- Today: actionable failed/pending posts, work counters, upcoming posts and basic metrics.
- Strategy (local preview): independent monthly goals, audience, value, themes,
  pace, CTA and notes; partial saving, editable monthly post slots and Studio
  title/format handoff. No Instagram connection, posts, metrics or AI API is
  required. Plans are workspace-wide, versioned by month; owners/editors save.
- Studio: single image / carousel, PNG/JPEG upload and JPEG conversion, size/aspect validation, ordering, caption limits, draft saving, atomic save-and-submit, live preview, search, state filters and calendar.
- Approval: comments, reason-required rejection, approve-and-schedule, optimistic version checks, editing invalidates approval, past schedules rejected.
- Server membership and role enforcement; cancellation and retry guards.
- PostgreSQL workspace/account ownership, RLS, state/event history and daily metric uniqueness.
- Facebook OAuth, permission verification, Page selection, Page-linked professional accounts, KMS-encrypted token storage.
- Cloud Tasks scheduling, OIDC-authenticated job endpoints, leased claims with attempt fencing, persistent container IDs and publish-request markers.
- Daily account metrics, paginated external post import, latest lifetime metrics for posts published within 90 days; partial failures and run history.
- Basic analysis: 7/30/90-day chart, per-post latest metrics, save rate, missing values distinct from zero.

## Verification performed

- TypeScript and production webpack build.
- Sixteen tests: scheduling precision, concurrency/redelivery, ambiguous results,
  container reuse, approval/roles/validation, media ownership, daily upserts,
  schema/RLS/FKs/API-role isolation, and Strategy with zero accounts/posts/metrics,
  monthly history, stale writes and valid bounded planning slots.
- Browser: uploaded the supplied PNG, JPEG conversion and preview, new draft persistence, timestamp persistence, submit, approve-and-schedule, cancel, edit-and-resubmit, calendar, analytics range switch and 390px responsive layout.
- Live staging checks completed on 2026-12-04: Cloud SQL connectivity, restricted runtime DB access, KMS-encrypted @mogcia import, three successful Scheduler-triggered saves, four daily account metrics plus four post lifetime metrics (eight unique rows), and exactly one verified Instagram post.
- The test was scheduled for 04:14:46 JST. Meta initially returned IN_PROGRESS; the saved container was reused by automatic retry, and Meta reports publication at 04:16:57 JST. The remaining duplicate delivery was exercised after publication: it completed without a second post or a new publish attempt.
- Meta post ID: 18120289388584152; permalink: https://www.instagram.com/p/Dgf208oDzKc/ . Caption equality and a single matching recent post were confirmed via Meta API. The queue was empty after redelivery.
- The user subsequently deleted that original test post. Its historical row remains; daily insight requests skip media absent from the fully paginated current Meta media list.
- The daily Scheduler is configured for 10:00 JST. Verification used its manual run operation three times; the next natural cron tick has not been observed yet. The local development preview remains a separate demo; the actual staging Cloud Run service requires IAM authentication.

## Staging setup

1. Use a separate staging PostgreSQL database (current deployment: Supabase Tokyo Free), private media bucket and KMS key. Use Secret Manager for META_APP_SECRET and DATABASE_URL. Copy config.example.env into your private environment and fill its values. For Supabase, follow SUPABASE-MIGRATION.md for the verified-TLS session pooler and server-only table permissions.
2. Run `npm run migrate` using a migration account. Runtime DATABASE_URL must use a non-superuser role with no BYPASSRLS; do not run the web app as the migration owner. Grant SELECT/INSERT/UPDATE on required tables. RLS is FORCE-enabled on tenant content tables; application membership checks are also mandatory.
3. Run `node --import tsx scripts/provision-workspace.ts FIREBASE_UID 'workspace name'` with the provisioning account. Member invitation UI and common-login migration are later work; existing Firebase identity is a replaceable bridge. Authentication verifies short-lived Firebase ID tokens in HttpOnly cookies (up to one hour), without granting Firebase session-creation or user-management IAM permissions.
4. Deploy the Dockerfile to a new Cloud Run service. Set APP_URL to its canonical HTTPS origin. Set the runtime service account credentials with ADC (no downloaded key in the repository).
5. Grant the service account only its needed Cloud SQL, bucket, KMS, Cloud Tasks enqueuer and OIDC signing permissions. The task/Scheduler identity must have the required service invocation permissions. Set JOB_AUDIENCE to APP_URL. Configure Firebase authorized domains and the existing Meta app's allowed v2 callback URL, `APP_URL/api/oauth/callback`.
6. On the usual trusted PC, log in and connect through Facebook. Register the workspace jobs using scripts/schedulers.sh after setting PROJECT_ID, WORKSPACE_ID, APP_URL and JOB_SERVICE_ACCOUNT. This script is not executed automatically and creates cloud resources when run.
7. Verify both accepted and refused job OIDC requests, approve a disposable test post, verify exactly one Meta publication, and run real sync twice to verify daily overwrite before moving clients.
8. Keep v1 data and tokens until an explicit migration is planned and validated.

## Operational decisions / remaining work

- Daily account windows currently use complete UTC days and run at 10:00 JST, after the UTC day has closed (09:00 JST). The reference's 06:00 JST schedule would be too early for that window. Display dates and posting times are JST. Confirm the chosen Graph version's metric boundaries during real integration.
- Reach is labelled as the sum of daily reach, with overlap. Saves/shares are the latest lifetime total over fetched posts, not activity attributable to the selected date range. No fabricated prior-period comparison or AI conclusions are displayed.
- If Meta acknowledges a publish but the response is lost, the saved publish-request marker blocks another publication. This becomes a failed post requiring reconciliation, rather than guessing the matching public post by caption/time. Automatic ambiguous-result reconciliation and a resolution UI remain to be added. There is no claim of exactly-once delivery across Meta's network boundary.
- A five-minute dispatch outbox repairs missing queue submissions. Posts are persisted before queue calls. A retry arriving before the next attempt time returns 503 rather than acknowledging away the job.
- Cloud Task's configured retry limit is three delivery attempts. Configure task timeout / Cloud Run timeout for worst-case carousel processing; retry accounting is conservative. A task exhausted while another lease is active can need operational re-enqueueing.
- Token expiration is currently unknown until token diagnostics are added; Settings says so. Revoked credentials are detected during sync and publishing. Proactive expiry notifications/refresh are not complete.
- Analytics API availability is account/version-dependent; unsupported metrics are not stored as zero. Follower change, audience data, stories and video publishing are outside this iteration.
- The store uses relational tenant/account/status/date keys and JSONB typed payloads for mutable fields/media. It loads one workspace aggregate and serializes writes using a workspace row lock. This favors correctness in the first build; pagination, normalized post_media and narrower row-level updates are required before high-volume use.
- KMS failures, IAM setup, v2 callback registration, external account removal, data deletion callbacks, domain/legal pages, common auth integration and production observability require staging validation before public launch.
- Review, AI suggestions, member invitation, billing, Reels and Stories remain
  later phases. Manual Strategy planning is implemented in the local preview.
- Strategy's additive `workspaces.strategies` JSONB column is ready in Supabase.
  After explicit user approval, the table-owner login was enabled with a
  15-minute expiry only for the column addition, then returned to NOLOGIN and
  its secret disabled. The live GCP application revision remains unchanged;
  the new Strategy UI is currently available in the local preview.

## Checks

```sh
npm run check
npm test
npm run build
```

## Current staging resources

Project: signal-9b304; region: asia-northeast1. Cloud Run: signal-v2-staging (IAM-private); current PostgreSQL: Supabase project ccrvnbyqbbkicurjqrnu, ap-northeast-1, Free organization signal. Media bucket: signal-9b304-v2-staging-media; queue: signal-v2-publish; Scheduler: signal-v2-daily (10:00 JST) and signal-v2-dispatch (every five minutes). Secrets are references only; no secret values are in the repository.

Cost reduction migration now targets Supabase Tokyo Free; see
`SUPABASE-MIGRATION.md`. The application was switched to Supabase on 2026-12-04;
Cloud Run revision signal-v2-staging-00005-hmc uses image 20261204-05, runtime
secret version 2 and the official CA file with certificate/hostname verification.
All 10 tables were copied and their complete contents matched. The old SQL
instance was permanently deleted at 06:28:53 JST on 2026-12-04 after a portable
backup restore test. The instance's disk and idle public IP are no longer kept;
see SUPABASE-MIGRATION.md. Four old database secret versions were disabled.
The earlier Neon plan was not executed. `scripts/copy-postgres.ts` performs a maintenance-only,
transactional copy to an empty target with row-content verification. Runtime
connections release idle clients after ten seconds and tolerate idle disconnects.

Supabase tables have FORCE RLS; anon/authenticated/service_role have no Signal
table grants. Server-only membership/session tables use policies limited to the
dedicated server roles. Runtime has no superuser, role-creation or RLS-bypass
privileges. Live cross-workspace reads returned no rows and a cross-workspace
insert was rejected. The temporary migration login is disabled, its secrets
disabled, and encrypted credential-transport records and local transport key
were removed. Supabase security advisors returned no findings after cleanup.

Supabase live verification: a new test was scheduled for 06:03:57 JST on
2026-12-04. Meta returned IN_PROGRESS on the first attempt; automatic retry reused
container 18137338774863754 and Meta confirms publication at 06:06:07 JST
(DB acknowledgement 06:06:10). Exactly one matching post was found, ID
18001569558025535, https://www.instagram.com/p/DggDUaPEgV7/ . A remaining duplicate
delivery was force-run after publication: the attempt counter stayed at 2,
no second post was created, and the queue emptied. This new test remains public
unless the user deletes it.

The configured Scheduler's manual run succeeded three times after migration:
05:59:42–45, 06:06:46–51 and 06:07:52–56 JST. Daily/post metric count became 12
and stayed at 12 unique rows on repeat. The natural 10:00 tick is configured but
was not observed during this verification. Original v1 service/data remain in place.

## Portable backup before Cloud SQL retirement

`node scripts/backup-and-verify.mjs` uses operator GCP credentials and the
restricted Supabase secret to create a consistent snapshot of the Signal
workspace's ten tables. It includes SQL schema and server-only grants/policies,
not database login passwords. It encrypts the compressed snapshot with AES-256-GCM,
wraps its random encryption key with the existing Signal KMS key, and writes only
the encrypted envelope to the private media bucket's `backups/` prefix.

Verification downloads that exact object generation, unwraps/decrypts it, and
restores all ten tables into an isolated in-memory PGlite PostgreSQL engine.
Every row hash and the restored access controls must match. This is a portable
application-data restore test, not a restore of the Cloud SQL managed image.
It is an operator-triggered snapshot, not a configured recurring backup service.
Keep the bucket, backup object, and KMS key/version: all are required for recovery.
Existing media files remain in the same bucket. New database login credentials
must be generated when provisioning a recovery database.

Cloud Run uses the full production dependency set in addition to the Next.js standalone output, because the Tasks SDK loads generated JSON files dynamically and automatic tracing omitted them in the initial staging build.

Evidence snapshots are kept under ignored .local/verification-*.json and in the private staging bucket under verification/. The initial reserved test was rescheduled on the same post record while correcting sub-second scheduling precision; only one post is intended for publication.

## AI機能

ルートの`.env.local`の`OPENAI_API_KEY`を設定します。開発時は保存したキーをサーバー側で読み、生成ボタンを押した時だけOpenAI Responses API（原稿）またはImages API（背景）へ送信します。本番は実行環境のシークレットから同じ変数名を設定してください。キーはブラウザに返しません。

Strategy・Reviewは`gpt-6.2-sol`、Studioの原稿・文章調整は`gpt-6-luna`、Strategyで明示的に選んだ深掘りは`gpt-6.2-astra`を使います。背景画像は`gpt-image-2.6-flare`で、1回1枚・1024角・medium品質・low complexity固定です。原稿と画像の生成を合算して月20回・最大$3、深掘りは月3回まで。`SIGNAL_AI_MONTHLY_BUDGET_USD`で上限を下げられます。これはワークスペース単位のアプリ内上限で、OpenAIアカウント全体の請求上限ではありません。失敗時に利用量が不明な場合は、保守的な予約額を残します。

同じ入力・同じデータの結果は再利用します。Strategy案を採用すると投稿計画が更新されますが、公開予約はStudioで別途設定します。実績不足時に数値予測は出しません。比較可能な観測が蓄積した場合だけ、過去の参考範囲を表示します。Reviewは対象月の実投稿（最大20件）と取得済み指標を使い、デモでは実績分析しません。

Studioでは投稿案からキャプション・ページ構成・背景指示を提案し、採用してから編集します。画像生成はページごとの明示操作で、同じ指示は保存済み画像を再利用します。画像1回あたり$0.50を保守的に予約し、利用量取得後に精算します。背景は非公開の既存メディア領域へ保存し、同一ワークスペースの認証付き画像ルートから読み込みます。見出し・本文・署名・任意のロゴはブラウザのCanvasで合成するため、文字編集によるOpenAI再課金はありません。制作原稿と背景・ロゴの参照は下書きに保存し、採用済みの同じページを更新すると投稿画像を差し替えます。承認・予約は既存フローで別途操作します。

## Vercel本番とGCPの接続

Vercel Productionは専用のサービスアカウントとOIDC Workload Identity FederationでGCPへ接続します。Googleの秘密鍵は保存しません。信頼条件はSignalのチームID・プロジェクトID・Productionに限定しています。Cloud Runは従来のADCを使います。

Vercelの`DATABASE_URL`は制限付きロールの東京transaction pooler（6543）、`DATABASE_CA_CERT`は証明書検証に使用します。両方をProductionのSecretへ登録します。`APP_URL`は公開ドメイン、`JOB_BASE_URL`と`JOB_AUDIENCE`は既存の非公開Cloud Runです。既存の予約キューと日次ジョブはGCPで動き続けます。Metaアプリ秘密情報はこの接続設定ではVercelへ移していません。

`configure-vercel-gcp.py`と`configure-vercel-env.mjs`は対象プロジェクトを固定した運営者向け設定スクリプトです。通常のアプリ起動では実行しません。

## SNSアカウントの切り替え

左上の選択はSNS名とアカウント名を表示し、同じワークスペース内で選択を保存します。Today・Strategy・Studio・Insight・Review・Settingsで同じアカウントを使い、未保存の編集がある場合は切り替え前に確認します。投稿・指標・保存履歴・月間計画・AI結果をアカウントごとに分けます。従来の共通計画は既存のMeta接続Instagramに引き継ぎ、AI予算は引き続きワークスペースで共有します。

既存のZernio接続を取り込むには、サーバー限定の`ZERNIO_API_KEY`、対象のSignalワークスペース`ZERNIO_WORKSPACE_ID`、対応する`ZERNIO_PROFILE_ID`を設定し、オーナーがSettingsの「Zernioの接続を反映」を押します。公式APIから設定済みprofileIdだけを取得して照合し、トークンやAPIキーはアカウントのpayloadにもブラウザにも渡しません。既存のInstagramはアカウントIDとMeta資格情報を保ったままZernioの参照を追加します。

Facebook・TikTokも画像1枚・カルーセル（最大10枚）・MP4動画（3秒〜10分、100MBまで）の承認・予約・公開に対応します。TikTokはcreator-infoの公開範囲・交流設定を取得し、プレビュー確認と明示的な同意を保存します。編集すると再承認が必要です。動画は10分の署名付きGCS PUT URLへ直接送り、サーバーで形式と実サイズを確認します。`config/media-cors.json`の許可先は本番ドメインと127.0.0.1:3100だけです。

予約時刻まではSignalのDBとCloud Tasksで管理し、時刻が来たらZernioへpublishNowで送信します。Zernio側へ未来予約を二重登録しないため、予約取消・編集は従来のSignalフローで完結します。永続化したIdempotency-KeyとexternalIdで二重作成を防ぎ、応答喪失時には同じexternalIdを先に照合します。不明な結果を23時間後に再送しません。TikTokのuploading等は公開済みと扱わず、最大1時間まで間隔を広げてジョブで照合します。新たな投稿は明示的な失敗確認後に編集・再承認して送ります。

分析同期はprofileIdとaccountIdを必ず指定し、最新90日・最大250投稿の日次増分と投稿別累計を保存します。TikTokは閲覧・いいね・コメント・シェア、Facebookはリーチ・閲覧・いいね・コメント・シェア・インプレッションを扱い、未提供指標は捏造しません。毎日のジョブはInstagram/MetaとFacebook・TikTok/Zernioを接続別に振り分けます。サンプル環境でも読み取り同期は確認できますが、Zernioへの公開はサーバーで禁止しています。

本番反映にはVercelとジョブ用Cloud Runへ同じバージョンを配備し、両方へZernioの3つの設定値を登録してください。APIキーはVercel SecretとGCP Secret Managerで扱い、ソース・DBのpayload・ブラウザへ渡さないでください。TikTokビジネス接続の動画は公開範囲が全員に限定される場合があります。ビジネス接続のAI写真はAPIでAIラベルを付けられないため、Zernioが直接公開を拒否することがあります。その場合はTikTokアプリで公開してください。顧客のセルフ接続OAuthと顧客ごとのprofile対応付けは別途実装が必要で、運営用Default profileを全顧客で共有しません。

検証: サンプル内でFacebook/TikTokの動画プレビュー・承認・予約・取消・分析同期を確認し、公開部分はモックで重複配信・応答喪失・処理中の照合を検証します。公式APIでisDraft:trueのZernio内部下書きを作成・読み取り・削除しても、SNS公開は行いません。


## Instagramコメント・広告成果（Zernio）

Inbox（/inbox）で投稿一覧・コメント・返信スレッドを手動取得します。旧/studio/commentsは/inboxへ転送します。返信はowner/editor/approverが内容を確認して明示送信し、サンプル環境からは送信しません。投稿一覧に含まれる投稿だけをワークスペース・アカウント単位の署名で参照し、返信直前に対象コメントとcanReplyを確認します。送信IDと内容のハッシュを既存sync_runsへ記録し、完了済み・結果不明の要求を再送信しません。コメント本文はDBへ保存せず、APIキーもブラウザーへ渡しません。コメント一覧はZernio側で最大10分キャッシュされます。

Insightの「広告の成果」で、同一ワークスペースの接続済みFacebookから広告アカウントを選び、90日以内の期間でキャンペーン別の消化金額・表示回数・クリック・CTR・CPC・CPMを取得します。publisher_platform=instagramで絞り込み、広告アカウント通貨・タイムゾーンを使用します。Instagramアカウント単体への帰属ではなく、その広告アカウントのInstagram配信分です。広告の作成・配信・予算変更や自動同期の有効化は行いません。取得は手動・読み取り専用で、広告の権限不足はZernio側で再接続してください。

公式仕様: https://docs.zernio.com/products/comments と https://docs.zernio.com/platforms/meta-ads/analytics 。


### SNS別URL

画面URLは /instagram/dashboard、/facebook/dashboard、/tiktok/dashboard のようにSNSを先頭に置きます。Studio・Inbox・Insight・Strategy・Review・Settingsのリンクも現在のSNSを維持し、アカウント切り替えは同じページの別SNS URLへ履歴を追加します。SNS指定URLは保存済みの前回選択より優先し、未接続SNSへ別SNSのデータは表示しません。同じSNSを複数接続している場合は account クエリでアカウントを区別します。旧/dashboard等は読み込み後に選択中SNSのURLへ置換し、旧/studio/commentsはInboxへ転送します。


### SNS別のページ内容とAI提案

lib/social-content.tsでSNSごとの対応形式・表示指標・目的/CTA/制作条件の例・AI指示を一元管理します。Todayの確認事項、Strategyの計画と形式、Studioの入力とプレビュー、Insightのカード/並び順、Reviewの観点、Settingsの対応機能がSNSに合わせて変わります。

Instagramはフィード画像/カルーセルと保存・シェア、Facebookは画像/複数画像/動画と説明・会話・リンク誘導、TikTokは動画を初期値として冒頭のつかみ・撮影/字幕/ナレーションの台本、写真スライドに対応します。Instagramのリール/ストーリーズ公開は未対応です。TikTokの視聴維持率/完了率、Facebookのリンククリックは取得済み指標に見せず、手動確認として区別します。

AI生成には選択中アカウントのSNS別指示と対応形式/指標を渡し、出力もSNS別schemaで検証します。動画の生成案は公開用captionと制作台本scriptを分離し、採用後の台本はPost.videoScriptに保存します。台本は投稿本文に追加せず、動画そのものや音源は生成しません。明示生成・採用の流れと既存の利用上限/キャッシュを維持します。


### 選択式Strategyと仮説ボード

目的・業種・年代/性別/地域/検討状況・強み（3つまで）・テーマ（6つまで）・週の時間/体制/期間/ペースを選択します。Instagram/Facebookの素材と形式、Facebookの使い方、TikTokの出演/尺/業種別検索語候補、今月の予定（12件まで）と任意の補足1行を保存します。検索語は業種別の固定候補で、検索ボリュームによる推薦やAIによる候補生成ではありません。3か月は方向性の入力で、今回作る枠は選択中の月のみです。サーバーが選択肢と上限を検証して既存のAI向け方針を組み立て、選んだ形式で投稿枠を作成します。旧計画は読み取り可能で、選択式へ切り替える際には旧方針をlegacyBriefへ保持し、既存投稿枠・AI利用履歴は維持します。

仮説は月・アカウントごとに12件まで保存します。見る指標、判定基準、確認日、検証状態、根拠の種類、参照した公開済み投稿、結果、継続/調整/停止を記録します。率の分母と分子は同一観測期間で比較し、結果は人が判断します。支持/不支持の保存には判定基準と投稿データまたは手動確認の根拠が必要です。判断できない場合も理由を保存します。他アカウントの投稿参照・未公開投稿の参照・閲覧者の編集は拒否します。AI案の採用では対応する指標の仮説候補を既存ボードへ追加し、記録済みの結果を上書きしません。ボードの変更は「計画を保存」で確定します。既存workspaces.strategiesのJSON保存を使うため、DBの権限変更・列追加・新しいマイグレーションは不要です。Reviewから翌月への採用と企画単位のSNS別派生は次の段階です。

### 共通企画からSNS別下書き

Studioの「企画からつくる」で、目的・相手・確定した事実・CTAを持つ共通企画を保存します。接続済みのInstagram・Facebook・TikTokから各1アカウント、対応する投稿形式を選択できます。初期値には選択中アカウントの当月Strategyを使用し、生成時には展開先アカウントのStrategyと既存のSNS別AIルールも参照します。

企画は元アカウント・月のStrategy JSON内に保存し、SNS別の子は通常の`posts`下書きとして`campaignId`で関連付けます。既存のJSON保存を使用するためDDL追加はありません。Strategyの通常保存でも企画を保持します。owner/editorのみ保存・生成可能です。生成はSNSごとに明示的に実行し、既存OpenAIのキャッシュ・費用予約・月間上限を適用します。画像構成または非公開の動画制作台本まで生成し、素材の生成・承認依頼・予約・公開は行いません。

再試行・同時作成でも同じ企画/アカウントの子を重複作成せず、既存の編集内容や承認状態を保持します。生成中に親企画が変わった場合は下書きに反映せず409を返します（生成費用は発生し得ます）。下書き作成済みの展開先・形式は親から変更できません。共通企画の文章を変更しても作成済み原稿は自動更新されず、通常のStudioで個別編集します。

### Review → 翌月Strategy

Reviewで振り返り本文と最大6件の改善案（続ける・調整して試す・やめる、SNS別の指標と判定方法）を保存できます。AIの振り返りは構造化した改善案も返し、確認後に編集フォームへ取り込めます。従来の文章のみのAI結果も本文を取り込んで手動で補えます。今月の仮説ボードの判断・結果を参照し、判断済みの項目を改善案へ取り込むこともできます。手動の記録・引き継ぎはAI未接続でも利用できます。

保存した振り返り本文と選択した改善案を、同じSNSアカウントの翌月Strategyに追加します。翌月が未作成なら今月の方針を初期値にし、日付を持つ予定・投稿枠・仮説の結果・AI課金履歴をコピーしません。既存の翌月計画がある場合は、その方針・枠・仮説・企画・利用履歴を維持します。「続ける／調整して試す」は検証前の仮説として追加し、「やめる」は参考方針として保存します。仮説は翌月末を確認日にし、実績や根拠の投稿を持ち越しません。翌月のStrategyとAI提案には引き継いだ内容を含めます。

既存のStrategy JSONで`review`と`reviewInputs`を保存し、通常のStrategy保存でクライアントが上書きできないサーバー管理項目にしています。owner/editorのみ操作可能、元レビューと翌月計画のバージョンを検証し、同じ引き継ぎの再試行で重複させません。同じ改善案IDはレビュー改訂後も仮説を重複追加しません（変更後の原稿・判定方法を既存仮説に自動上書きしません）。仮説12件の上限超過時は全体を保存せずエラーを返します。月ごとの引き継ぎ履歴は24件までです。引き継ぎそのものはAIリクエスト・投稿・承認依頼・予約を実行しません。AI生成は既存の月間上限・キャッシュ・費用計上を使用します。

AI入力では、引き継ぎ履歴を直近の本文（最大1,000文字）とID単位で重複を除いた最新12件の改善案に要約し、切り詰めた項目は明示します。元の振り返り・改善案・履歴は保存したままです。

共通企画からのAI生成は、サーバーで保存済み企画と展開先を照合し、企画の事実・相手・CTAを一次資料にします。月間Strategyの別テーマや相談導線で企画を置き換えないよう制作指示を分離しています。

### 運営担当（operator）とお知らせ

運営担当はFirebaseのUIDを`operators`へ登録して有効化します。レジストリはランタイムDBロールから読み取り専用であり、アプリ内に自己昇格・他の運営担当を登録するAPIはありません。全体お知らせの管理権限は`can_manage_notices`で分けます。通常の運用代行はレジストリ登録だけでは顧客データにアクセスできません。`is_admin=true`かつ有効な運営管理者だけが全ワークスペースを管理できます。

運営管理者がSettingsの「運用代行の割り当て」で登録済みの運用代行を選択すると、専用の`operator_assignments`にそのワークスペースの担当を登録し、アプリ内では`operator`として扱います。既存のowner/editor/approver/viewer権限を自動では置き換えません。解除はその担当レコードを無効にし、作成済みの投稿・制作原稿は残します。既存のmembershipsへの削除権限は追加せず、所属情報は変更しません。追加・解除の操作は`operator_access_events`へ記録します。運営担当は左上のワークスペース切り替えで担当先を選び、その先のSNSを選択して下書き作成・編集・承認依頼を行います。投稿は最初から担当先ワークスペースに保存するため、顧客間でメディアや認証情報を移送しません。お客さん側のStudio承認待ちに表示され、承認・差し戻しは既存のオーナー／承認者が操作します。メール送信や外部通知は追加していません。

運用代行は担当先のSNS接続と承認ルールを管理できます。投稿の承認・予約・公開・予約取消・再試行は従来どおり顧客の承認フローに従います。編集できる投稿は下書き・承認待ち・修正依頼に限定します。運営担当が作成または編集した投稿にはサーバー側で`operatorApprovalRequired`を付け、承認任意の顧客でも承認を必須にします。通常の編集でこのフラグは外れず、内容変更時には再承認を要求します。投稿ワーカーもフラグを確認し、未承認で配信しません。

`/operator`で全体または担当ワークスペース向けのお知らせを500文字まで編集・公開・非表示にできます。担当先向けの有効なお知らせを全体より優先表示します。本文はReactのテキストとして表示し、HTMLを実行しません。保存はリビジョンを確認し、編集UID・本文・公開状態・日時の履歴を保持します。所属先のない運営担当もログインしてお知らせを管理できます。運営担当の4テーブルは非公開の`signal_operator`スキーマへ分離し、Supabase Data APIロールにはスキーマ・テーブルの権限を付けず、RLSを強制します。新環境では既存DB移行後に`supabase/migrations/20261205222141_operator_support.sql`を適用してください（`npm run migrate`にも含まれます）。

### SNSアカウントのセルフ接続

Settingsのオーナー向け接続ボタンから認証を開始できます。Instagramは「Instagramで接続」（Facebook不要・Zernio経由）と「Facebookで接続」（既存のMeta直接連携・Facebookページを選択）の両方に対応します。Instagramログインはビジネス／クリエイターアカウント向けで、posting・analytics・commentsだけを要求します。広告はFacebookの追加接続が必要です。Facebook・TikTokはZernioの認証・選択画面から戻ると接続を保存します。Instagramのコメント・広告の追加連携は、接続済みのInstagramと同じユーザー名に限定します。

Zernioの新規顧客は`externalId=signal:<workspace UUID>`で専用profileを検索し、最初の接続操作時だけ作成します。名前とexternalIdは固定し、作成時のIdempotency-Keyと検索によって再実行・応答不明時の重複を防ぎます。既存の`ZERNIO_WORKSPACE_ID`に対する`ZERNIO_PROFILE_ID`の対応は維持します。共有APIキーにはprofilesの参照・作成とconnectの権限が必要です。契約によるprofile数・アカウント数の上限に達した場合は接続を停止して案内します。APIキーとprofile IDの手入力を顧客に求めません。

認証状態は既存の`oauth_states`に10分間保存し、UID・ワークスペース・SNS・ブラウザのHttpOnly Cookieと照合して一度だけ消費します。コールバックのaccountIdや成功フラグだけでは登録せず、APIから取得したアカウントのprofile・SNSを検証してから保存します。認証中に左上の選択先が変わっても、元のワークスペースのオーナー権限を再確認してそこへ戻ります。新しいDB列・権限・シークレットは不要です。ローカルのサンプル環境では実際のSNS接続を開始しません。

Instagramログインの接続方式もOAuth stateのダイジェストに含め、コールバックURLの方式変更を拒否します。新しいInstagramログイン接続は既存のMeta直接連携を上書きせず別の接続として保存し、アカウント切り替えに接続方式を表示します。既存の投稿と分析データは元の接続に残ります。画像1枚・カルーセルの承認／予約投稿、Zernioからの分析同期、コメント取得・返信に対応します。Zernioの`saves`はSignalの`saved`として保存します。リールの公開は従来どおり未対応です。

### SNS別Settingsと管理者階層

Settingsは`/instagram/settings`・`/facebook/settings`・`/tiktok/settings`に分け、それぞれのSNSのアカウントだけを表示します。旧`/settings`は選択中SNSの設定へ案内します。接続の追加・再接続は、常に現在選択中のワークスペースの権限を検証して実行します。再接続には同じワークスペースの保存済みアカウントIDを使い、Zernioへ`reconnectAccountId`を渡します。

権限は運営管理者（`admin`）→担当する運用代行（`operator`）→クライアント（既存のowner/editor/approver/viewer）の順で扱います。adminは既存の非公開レジストリ`operators.is_admin`をDBで有効にしたUIDだけに適用し、クライアントからのロール指定を信用しません。メンバーシップのDBロール制約は変更しません。ワークスペースの承認ルール変更はadminと担当operatorだけが可能です。ownerであってもクライアントは閲覧専用で、APIへの直接POSTも拒否します。担当割り当てのUI/API/RLSはadmin限定です。ランタイムから管理者区分を更新する権限はありません。新しい環境では`supabase/migrations/20261206023907_managed_settings_roles.sql`も適用します。

各SNSのカードは「接続情報を保存済み」と、実際の認証状態を確認した「接続確認済み」を区別します。`POST /api/connections/check`はMetaのアカウント照会またはZernioのaccount healthを読み、確認時刻・投稿権限・分析権限の判定だけを保存します。トークンやproviderの詳細エラーは返しません。通信失敗を接続成功や切断とみなさず、確認できない状態として表示します。接続確認で投稿や削除は行いません。

### 接続操作と接続先の変更

未接続時は「接続する」、保存済みの接続は「接続を確認」「再接続」「接続先を変更」に整理します。データ同期は別の操作欄に置きます。再接続は保存済みのZernioアカウントID、または暗号化したMeta接続待ち情報内のInstagram IDで同じ接続先に限定します。

新しい認証と対象アカウントの照合が完了したときにだけ同じSNSの接続先を切り替えます。旧接続には`replacedBy`を記録して切断状態にし、アカウント切り替えの候補から外します。旧接続の投稿・指標は移動・削除せず保持し、予約は下書きへ戻します。公開中・公開結果不明の投稿があるときは変更を拒否します。接続一覧の更新は保存済みの接続状態だけを反映し、履歴の接続を復活させたり未選択の接続を新規追加したりしません。既存の複数接続は削除せず、新しい接続先が確定したタイミングで同一SNSを整理します。

### Instagramストーリーズ

Zernio経由のInstagram接続で、Studioの公開先をストーリーズに切り替えられます。画像またはMP4動画1つ（動画3〜60秒）を下書き・修正依頼・承認・予約する既存のフローに対応します。`Post.placement = "story"`をJSON payloadに保存し、配信時に`platformSpecificData.contentType = "story"`を送ります。制作メモは公開リクエストのcontentに含めません。Meta直接接続はこの機能の対象外です。

Instagramの日次同期・手動同期は、公開中とZernio保存済みのストーリーズも取得します。公開中は専用insights、保存済みは保存された指標を利用し、欠損値・取得失敗を0に変換しません。取得できなかった場合は同期をpartialにします。投稿一覧では形式で絞り込め、Insightにストーリーズ専用の成績表を表示します。接続以前の期限切れストーリーズやハイライト全件を復元する機能ではありません。予約配信には同じplacementに対応したGCPワーカーが必要です。

### kagimoの会社管理API（初期状態は無効）

会社一覧・詳細を読む専用APIは `/api/management/organizations` と `/api/management/organizations/{organizationId}` です。管理API専用のRS256署名・短命JWT、有効なMOGCIA管理者との本人ID対応付け、会社とワークスペースの明示的な対応付けを確認します。Firebaseのブラウザセッション、OIDC用クライアント、契約API用の鍵では呼び出せません。OIDC・契約連携の有効化とは独立しています。

新しい環境では、対応付けmigrationと鍵の登録・実環境間の検証が完了するまで`KAGIMO_ADMIN_API_ENABLED=0`を維持します。既存本番の読み取り連携は2026-12-06にkagimoの会社一覧・詳細で確認済みです。OIDCログインと契約連携は引き続き`KAGIMO_ENABLED=0`、`KAGIMO_CONTRACTS_ENABLED=0`です。本人・会社IDの対応付けと管理者の登録は、Git対象外の確認済み情報を使い管理者接続で行います。

読み込み表示は `components/SignalLoader.tsx` に統一しています。rootおよびcatch-allルートのloading/error、ワークスペースの取得、セクションとボタン内の進行表示にA案を使います。最初の300msを非表示、8秒後は再読み込みを案内し、動きを減らす設定にも対応します。
