# Supabase Tokyo Free migration

Status: switched to Supabase on 2026-12-04; actual-publication verification and
old Cloud SQL shutdown are recorded in the final evidence section below.
Replaces the unexecuted Neon migration plan.

Verified target: existing project ccrvnbyqbbkicurjqrnu, organization signal
(nffioypaqeotosgllmda), Free, Tokyo ap-northeast-1, PostgreSQL 17.12.
The source was PostgreSQL 16; the application schema copy into 17 succeeded.
Session pooler host was supplied by the user from the Connect panel.
All ten tables matched; initial data included 19 posts, 8 events, 8 metrics,
3 sync runs and 1 account. Initial runtime data hashes matched as well.
Backup ID 1796330863259 completed successfully before maintenance.
New runtime revision: signal-v2-staging-00005-hmc, image 20261204-05.

## Target and security

- Dedicated staging project `signal-v2-staging`, an organization on the Free
  plan, explicit `ap-northeast-1` (Tokyo). Do not choose the APAC general region.
  Verify actual project region and organization subscription before copying.
- Use the shared session pooler on port 5432 for GCP IPv4 connectivity. Copy
  its actual hostname from the project; do not guess a pooler cluster index.
- Store connection URLs in GCP Secret Manager; mount the project's CA certificate
  if needed and require `sslmode=verify-full`. Never disable certificate validation.
- Dedicated `signal_v2_app` login, NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS.
  Grant schema USAGE and SELECT/INSERT/UPDATE on Signal tables, with DELETE only
  on oauth_states/oauth_pending. Keep owner login for migrations only. Verify
  that the role is not a member of a privileged owner or API role.
- Run 001_core.sql and 002_private_api.sql atomically: preserve FORCE RLS and
  revoke access for PUBLIC, anon, authenticated and service_role. These tables
  are accessed through the GCP backend, not the Supabase Data API. Disable the
  Data API for this dedicated project if available. Confirm grants with real
  anon/authenticated API requests and the restricted PostgreSQL connection.
- Firebase authentication, nonpublic GCS images, existing GCP KMS encrypted Meta
  tokens, Cloud Tasks and Scheduler stay in GCP. No new Facebook login required.

## Preflight and copy

1. Snapshot Run revision/secret references, Scheduler schedules and queue state.
   Measure Signal table/index sizes and ensure headroom within 500 MB Free quota.
   Confirm a recoverable Cloud SQL backup; copy no plaintext credentials to disk.
2. Pause both staging Scheduler jobs and the publish queue. Deploy the current
   app with SIGNAL_MAINTENANCE=1 and wait for previous revision requests and
   in-flight Tasks/jobs to complete. The maintenance gate returns 503 before
   session creation, app reads/writes, OAuth and job handlers access the DB.
   Halt if publication status is uncertain or a publishing lease remains.
3. In a private GCP migration job, inject SOURCE_DATABASE_URL and
   TARGET_DATABASE_URL as admin secret references. Execute the bundled
   `scripts/copy-postgres.ts` with MIGRATION_WRITES_PAUSED=1. It locks source
   tables, takes a consistent snapshot, creates/hardens target schema, refuses
   an occupied target, copies IDs and encrypted credentials, verifies full row
   contents and RLS, and commits atomically. It prints table counts only.
   Target credentials must have schema migration rights. Keep writes paused
   after copying until cutover or rollback is finished.
4. Provision the restricted target login. Verify counts/content, role attributes,
   per-workspace isolation and denied API access before changing app credentials.

## Cutover and verification

5. Deploy app and read-only inspection job with new runtime URL secret and
   remove their Cloud SQL attachment. Remove SIGNAL_MAINTENANCE after checking
   the new revision can connect. Leave the publish queue paused initially.
   Disable old bootstrap/migration job execution paths to the old database.
6. Keep dispatch at five-minute recovery intervals: unlike Neon, Supabase Free
   pricing does not depend on five-minute compute suspension. Keep the daily
   cron at 10:00 Asia/Tokyo. The earlier one-hour queue-recovery proposal is
   unnecessary here; warnings must match the current schedule.
7. Verify read/save/submit/approve/schedule with the real restricted role and
   Cloud Tasks OIDC. The user authorized a real reservation test in this
   migration request. Use a new record and an unmistakable migration-test caption
   with the previously supplied test image; report its scheduled time before
   dispatch. Do not recreate the deleted record `18120289388584152` or reuse its
   normal promotional caption. A cancelled future task proves enqueue/cancel
   only, not actual publication. Confirm exactly one new publication and record
   its permalink; deletion of that new test is a separate action.
8. Resume queue/Scheduler and invoke the configured daily Scheduler twice.
   Check successful daily metric rows and unique-key upsert, no duplicate posts,
   no active leases/errors, and correct account. Report manual invocations
   separately from a naturally observed 10:00 tick.
9. Only after successful end-to-end verification, stop the old Cloud SQL
   `signal-v2-staging` using activationPolicy NEVER in project signal-9b304.
   Verify state; leave data and backups intact. Compute billing stops but disk
   and backup charges remain. Permanent deletion was subsequently authorized by
   the user after checking an independent recoverable backup (see below).

## Recovery and operating limits

- Before new writes, rollback by restoring the original revision/secret and
  recorded schedules. After target writes, freeze again and reconcile/copy new
  records back before rollback; never point at the stale old database.
- Establish a private automated backup/export policy: Supabase Free is not the
  paid-plan daily backup service. Test restore and protect encrypted credentials.
- Free allows 500 MB database storage and pauses after a week of inactivity.
  Daily insight traffic is real usage, but do not promise that all pauses or
  availability incidents are prevented. Alert on sync failures and monitor size.
- App/queue/storage/KMS plus retained Cloud SQL disk/backups can still incur GCP
  fees. Supabase Pro is a separate plan change, not authorized by this migration.

References:
- https://supabase.com/docs/guides/platform/regions
- https://supabase.com/docs/guides/database/connecting-to-postgres
- https://supabase.com/pricing

## Final verification, 2026-12-04 JST

- Full source/target contents matched for all 10 tables. App aggregate hashes
  also matched before any new writes. Initial copied rows: 1 workspace,
  1 membership, 1 account, 19 posts, 8 events, 8 metrics and 3 sync runs.
- App uses Supabase runtime secret version 2 and CA secret version 1. Official
  certificate source: https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
  SHA-256 fingerprint: 807025AD50D4ED219D2C9C7D299C004F824EB00CF7F65AFEF607D07B72E6CAFA.
  Live TLS client encryption and certificate authorization both true.
- Live restricted-role reads and denied cross-workspace writes verified. Supabase
  security advisor findings: none. Temporary transport records/key removed,
  migration role NOLOGIN, migration secrets disabled. Bootstrap job retired
  without DB credentials; ops/migration-check jobs use Supabase runtime only.
- New post 07c06a1a-1388-422e-9eef-06bae61a7f2e scheduled 06:03:57. First
  attempt waited for Meta image processing. Same container reused; Meta public
  timestamp 06:06:07, DB acknowledgement 06:06:10.462. Remote ID
  18001569558025535; https://www.instagram.com/p/DggDUaPEgV7/ . Caption matches,
  exactly one matching recent post. It has not been deleted by this migration.
- Duplicate delivery after publication skipped; attempts stayed 2 and queue
  emptied. Three successful configured Scheduler manual runs after migration;
  12 metric rows = 12 unique IDs, unchanged on repeated save. Daily 10:00 JST
  and five-minute dispatch remain enabled. Natural 10:00 execution not observed.
- Old Cloud SQL signal-v2-staging: STOPPED, activationPolicy NEVER. Source
  data/backup retained; storage/backup fees remain. New writes live in Supabase;
  rollback must reconcile them before switching to the old copy.

## Subsequent permanent-retirement request, 2026-12-04 JST

The user explicitly requested verification of the backup and full retirement
of the old Cloud SQL to remove its idle IPv4 and disk fees. That supersedes the
initial stop-only recovery plan above.

- Native pre-migration backup 1796330863259 was confirmed SUCCESSFUL. Since an
  instance deletion may remove its native backups, an independent current
  Signal snapshot was created in private GCS, with no dependency on Cloud SQL.
- Backup object:
  `gs://signal-9b304-v2-staging-media/backups/retire-cloudsql-2026-12-03T21-26-21-873Z.json.enc`
  generation `1796333185556975`, encrypted size 26,737 bytes. The adjacent
  `.verification.json` records full row hashes and restore-test results.
- Snapshot covers all 10 application tables, including 20 posts, 13 events,
  12 metric rows, 6 sync runs, 1 membership and 1 connected account. SQL schema
  and server access policies are embedded. Meta credentials remain KMS-encrypted;
  the whole compressed archive is additionally protected by AES-256-GCM with
  a KMS-wrapped key. Database login passwords are not exported.
- The actual uploaded object generation was downloaded and decrypted, restored
  into isolated in-memory PGlite, and all row hashes matched. Restored runtime
  access, tenant isolation and denied anonymous access were verified. No live
  tables were altered by this restore test. This validates the portable Signal
  snapshot, not the Cloud SQL managed-image restore path.
- All current Cloud Run services/jobs were inspected: none references the old
  instance or its database URL secrets. V1 worker and v2 remain in place.
- Four old Cloud SQL-only secret versions were disabled. Supabase/KMS/media
  resources remain required and must be retained. A recovery database needs new
  login credentials and the existing KMS key to decrypt the protected snapshot.
- Deletion operation: `6003df15-d0a2-4f18-8bc5-f1f20000002b`; completion status
  and post-deletion checks are recorded in `.local/cloudsql-retirement.json`.
  No additional Cloud SQL final backup was requested; the verified portable GCS
  snapshot is the retained recovery artifact. Native old-instance backups are
  not relied on after deletion.
- Deletion completed without errors at 06:28:53 JST. The instance is absent
  from the project. Its disk/public IPv4 allocation is no longer retained.
  Source backup records on the deleted instance are historical only; recovery
  now uses the independent GCS archive and retained KMS key.
