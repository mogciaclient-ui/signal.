"""Explicit staging cutover steps. Passwords remain secret references."""
import json,pathlib,subprocess,sys
root=pathlib.Path(__file__).resolve().parents[1]/'.local'
project='--project=signal-9b304'; region='--region=asia-northeast1';location='--location=asia-northeast1'
def run(args):
    if subprocess.run(['gcloud']+args+[project,'--quiet']).returncode:
        raise SystemExit('Cutover step failed; leave writers paused and inspect current state.')
mode=sys.argv[1]
if mode=='maintenance':
    if not (root/'supabase-before-run.json').exists():
        config=subprocess.check_output(['gcloud','run','services','describe','signal-v2-staging',project,region,'--format=json'],text=True)
        (root/'supabase-before-run.json').write_text(config)
    for job in ['signal-v2-daily','signal-v2-dispatch']:
        run(['scheduler','jobs','pause',job,location])
    run(['tasks','queues','pause','signal-v2-publish',location])
    run(['run','services','update','signal-v2-staging',region,
         '--image=asia-northeast1-docker.pkg.dev/signal-9b304/signal-v2-staging/app:20261204-05',
         '--update-env-vars=SIGNAL_MAINTENANCE=1'])
elif mode=='target':
    run(['run','services','update','signal-v2-staging',region,'--clear-cloudsql-instances',
         '--update-secrets=DATABASE_URL=signal-v2-supabase-runtime:2,/var/run/db-ca/supabase.crt=signal-v2-supabase-ca:1',
         '--update-env-vars=SIGNAL_MAINTENANCE=0'])
elif mode=='resume':
    run(['tasks','queues','resume','signal-v2-publish',location])
    for job in ['signal-v2-daily','signal-v2-dispatch']:
        run(['scheduler','jobs','resume',job,location])
else:raise ValueError('Invalid mode')
