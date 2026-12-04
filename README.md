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
