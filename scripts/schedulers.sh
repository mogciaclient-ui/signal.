#!/bin/sh
# Run only after staging deployment, replacing the required variables below.
set -eu
: "${PROJECT_ID:?}" "${WORKSPACE_ID:?}" "${APP_URL:?}" "${JOB_SERVICE_ACCOUNT:?}"
gcloud tasks queues create signal-v2-publish --project="$PROJECT_ID" --location=asia-northeast1 --max-attempts=3 --min-backoff=120s --max-backoff=600s --max-concurrent-dispatches=2
# Complete UTC daily windows finish at 09:00 JST; collect them at 10:00 JST.
gcloud scheduler jobs create http "signal-v2-daily-$WORKSPACE_ID" --project="$PROJECT_ID" --location=asia-northeast1 --schedule='0 10 * * *' --time-zone=Asia/Tokyo --uri="$APP_URL/api/jobs/sync?workspace=$WORKSPACE_ID" --http-method=POST --oidc-service-account-email="$JOB_SERVICE_ACCOUNT" --oidc-token-audience="$APP_URL" --attempt-deadline=1800s
gcloud scheduler jobs create http "signal-v2-dispatch-$WORKSPACE_ID" --project="$PROJECT_ID" --location=asia-northeast1 --schedule='*/5 * * * *' --time-zone=Asia/Tokyo --uri="$APP_URL/api/jobs/dispatch?workspace=$WORKSPACE_ID" --http-method=POST --oidc-service-account-email="$JOB_SERVICE_ACCOUNT" --oidc-token-audience="$APP_URL"
# Monthly reports are idempotent; create a dedicated retry point after daily sync.
gcloud scheduler jobs create http "signal-monthly-reports-$WORKSPACE_ID" --project="$PROJECT_ID" --location=asia-northeast1 --schedule='15 10 1 * *' --time-zone=Asia/Tokyo --uri="$APP_URL/api/jobs/reports?workspace=$WORKSPACE_ID" --http-method=POST --oidc-service-account-email="$JOB_SERVICE_ACCOUNT" --oidc-token-audience="$APP_URL" --attempt-deadline=1800s
