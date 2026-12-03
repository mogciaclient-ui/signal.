"""Run reviewed code with secret references; never embed connection values."""
import json,pathlib,subprocess,sys
root=pathlib.Path(__file__).resolve().parents[1]
mode=sys.argv[1]
jobname=sys.argv[2] if len(sys.argv)>2 else 'signal-v2-migration-check'
if jobname not in ['signal-v2-migration-check','signal-v2-ops'] or (jobname=='signal-v2-ops' and mode!='inspect-test'):
    raise ValueError('Unsupported job target')
if mode not in ['source-check','copy','target-grant','target-check','prepare-test','inspect-test','strategy-schema']:
    raise ValueError('Unsupported migration operation')
config=json.loads((root/'.local/staging-config.json').read_text())
env=json.loads((root/'.local/staging.env.yaml').read_text())
env.update({'STAGING_WORKSPACE_ID':config['workspaceId'],'STAGING_ACCOUNT_ID':config['accountId'],
            'OWNER_AUTH_SUBJECT':config['owner'],'MIGRATION_OPERATION':mode})
env['SIGNAL_MAINTENANCE']='0'
source=mode in ['source-check','copy']
if source and (root/'.local/cloudsql-retirement.json').exists():
    raise SystemExit('Old Cloud SQL is permanently retired. Restore the verified portable backup into a new database instead.')
secrets=('SOURCE_DATABASE_URL=signal-v2-staging-database-admin:latest,TARGET_DATABASE_URL=signal-v2-supabase-migration:2'
         if mode=='copy' else 'DATABASE_URL='+('signal-v2-staging-database-runtime:latest' if source else ('signal-v2-supabase-migration:2' if mode in ['target-grant','strategy-schema'] else 'signal-v2-supabase-runtime:2')))
if mode=='copy':env['MIGRATION_WRITES_PAUSED']='1'
if not source or mode=='copy':secrets+=',/var/run/db-ca/supabase.crt=signal-v2-supabase-ca:1'
envpath=root/'.local/migration-job.env.yaml';envpath.write_text(json.dumps(env))
args=['gcloud','run','jobs','deploy',jobname,'--project=signal-9b304','--region=asia-northeast1',
      '--image=asia-northeast1-docker.pkg.dev/signal-9b304/signal-v2-staging/app:20261204-'+('04' if mode=='source-check' else '05'),
      '--service-account='+('signal-v2-bootstrap' if mode in ['copy','target-grant','strategy-schema'] else 'signal-v2-staging')+'@signal-9b304.iam.gserviceaccount.com',
      '--set-secrets='+secrets,'--env-vars-file='+str(envpath),'--command=node',
      '--max-retries=0','--task-timeout=600s','--memory=512Mi','--quiet']
args+=['--set-cloudsql-instances=signal-9b304:asia-northeast1:signal-v2-staging'] if source else ['--set-cloudsql-instances=']
if mode=='copy':
    args+=['--args=scripts/copy-postgres.mjs']
else:
    code=(root/('scripts/strategy-schema.mjs' if mode=='strategy-schema' else 'scripts/supabase-hardening.mjs' if mode=='target-grant' else '.local/migration-check.mjs')).read_text()
    if '~SIGNAL~' in code:raise ValueError('Argument delimiter collision')
    args+=['--args=^~SIGNAL~^--input-type=module~SIGNAL~--eval~SIGNAL~'+code]
if subprocess.run(args).returncode: raise SystemExit('Migration job deployment failed; code arguments omitted.')
if subprocess.run(['gcloud','run','jobs','execute',jobname,'--project=signal-9b304','--region=asia-northeast1','--wait','--quiet']).returncode:
    raise SystemExit('Migration job execution failed; inspect sanitized logs.')
