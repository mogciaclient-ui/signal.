# Neon migration — prepared, not yet applied

Superseded by `SUPABASE-MIGRATION.md` after the user chose Supabase Tokyo Free.
This Neon plan was never applied.

Scope: GCP v2 staging only. The v1 database and Meta connection stay in place.
Neon account connection is required before provisioning or copying any data.

## Target

- PostgreSQL 16, nearest available region to Tokyo, minimum compute, automatic
  suspend after 300 seconds. Start with Free only if its limits fit the account.
- Keep the schema, ownership constraints and FORCE RLS. Create a separate
  `signal_v2_app` login with NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  grant CONNECT, schema USAGE and SELECT/INSERT/UPDATE only on Signal tables.
  Never use Neon's owner role as the application credential.
- Use TLS with certificate verification. Store the restricted-role connection
  URL in a new GCP Secret Manager secret; keep the old reference for rollback.
- Keep media in GCS and tokens encrypted with the existing GCP KMS key.

## Cutover

1. Record current Run revision, database secret version and job schedules.
   Export a private Cloud SQL backup. Check for publishing jobs and pending
   reservations; reconcile any uncertain publication before maintenance.
2. Temporarily disable staging writes, pause both Scheduler jobs and the Tasks
   queue, and wait for in-flight requests to finish. Keep this maintenance state
   until cutover completes so that the source cannot change after the copy.
3. Run `node --import tsx scripts/copy-postgres.ts` in a private migration job.
   Inject SOURCE_DATABASE_URL and TARGET_DATABASE_URL using secret references,
   and set MIGRATION_WRITES_PAUSED=1 only after step 2. Target uses the migration
   owner role, source uses a migration role permitted to lock/read all tables.
   The script requires an empty target, copies in one transaction, preserves
   IDs and encrypted tokens, verifies all row contents and RLS, and logs counts
   only. It does not create a dump file or alter source data.
4. Create the restricted target login and test tenant isolation and membership
   with that login. Deploy Run using its new URL secret and remove the Cloud SQL
   socket attachment. Move ops jobs off the old database too; disable bootstrap
   job access to it. Do not print secret values in commands or logs.
5. Change dispatch from every five minutes to hourly (`0 * * * *`). Keep daily
   collection at 10:00 Asia/Tokyo. Normal reservations already enqueue Tasks at
   save/approval time; hourly dispatch is recovery for queue registration failure
   and reservations beyond the Cloud Tasks scheduling horizon. If registration
   fails, the UI must explicitly warn that recovery can take up to one hour.
   Retry delivery remains handled by Cloud Tasks independently of hourly dispatch.
6. Verify reads, approval, future task registration (without publishing), daily
   upsert and forbidden cross-workspace access. Resume queue and jobs. Do not
   recreate or republish the user's deleted Instagram test post. Observe an
   idle period longer than five minutes and confirm suspend/reactivation and
   successful job invocation after wake-up. Record compute usage as well as rows.
7. After successful cutover, stop the old staging Cloud SQL instance (retains
   storage/backup charges). Retire it only after the rollback window and a
   verified recoverable backup; deletion is a separate destructive action.
   Until then report remaining SQL storage costs, not the fully retired estimate.

## Rollback

Before writes resume, redeploy the previous revision/secret and restore recorded
job schedules. After target writes resume, pause all writers again and reconcile
or migrate those changes back first: never switch to a stale source database.

## Cost assumptions

One account, four image posts/month, daily insights and low interactive usage.
Hourly recovery adds roughly 24 five-minute active windows per day (about 60
compute-hours/month before user activity, assuming each window suspends normally).
CU-hours depend on compute size; connections, dashboards and monitoring can
extend activity. No minimum monthly-cost guarantee is made. Monitor actual usage.

References:
- https://neon.com/docs/introduction/scale-to-zero
- https://neon.com/pricing
- https://neon.com/docs/connect/connection-pooling
