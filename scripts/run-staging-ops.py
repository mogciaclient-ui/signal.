"""Execute prepared staging test/inspection code; secrets remain Cloud Run refs."""
import json,pathlib,subprocess,sys
root=pathlib.Path(__file__).resolve().parents[1];config=json.loads((root/'.local/staging-config.json').read_text());mode=sys.argv[1]
if mode!='inspect':raise SystemExit('Old Cloud SQL test preparation is retired. Do not recreate the deleted original test.')
raise SystemExit(subprocess.run([sys.executable,str(root/'scripts/run-migration-job.py'),'inspect-test']).returncode)
if mode not in ['prepare','inspect','reschedule']:raise ValueError('invalid operation')
env=json.loads((root/'.local/staging.env.yaml').read_text());env.update({'OWNER_AUTH_SUBJECT':config['owner'],'STAGING_WORKSPACE_ID':config['workspaceId'],'STAGING_ACCOUNT_ID':config['accountId'],'TEST_MEDIA_PATH':config['mediaPath'],'TEST_CAPTION':config['caption'],'STAGING_OPERATION':mode})
(root/'.local/ops.env.yaml').write_text(json.dumps(env))
code=(root/'.local/staging-db-job.mjs').read_text()
args=['gcloud','run','jobs','deploy','signal-v2-ops','--project=signal-9b304','--region=asia-northeast1','--image=asia-northeast1-docker.pkg.dev/signal-9b304/signal-v2-staging/app:20261204-04','--service-account=signal-v2-staging@signal-9b304.iam.gserviceaccount.com','--set-cloudsql-instances=signal-9b304:asia-northeast1:signal-v2-staging','--set-secrets=DATABASE_URL=signal-v2-staging-database-runtime:latest','--env-vars-file='+str(root/'.local/ops.env.yaml'),'--command=node','--args=^~SIGNAL~^--input-type=module~SIGNAL~--eval~SIGNAL~'+code,'--max-retries=0','--task-timeout=300s','--memory=512Mi','--quiet']
subprocess.run(args,check=True)
subprocess.run(['gcloud','run','jobs','execute','signal-v2-ops','--project=signal-9b304','--region=asia-northeast1','--wait','--quiet'],check=True)
