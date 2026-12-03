"""Configure keyless access for exactly the Signal Vercel production project."""
import subprocess, json
PROJECT='signal-9b304'
SA='signal-vercel-production@signal-9b304.iam.gserviceaccount.com'
def run(args):
 p=subprocess.run(['gcloud',*args,'--project='+PROJECT,'--quiet'],capture_output=True,text=True)
 if p.returncode: raise RuntimeError(p.stderr.strip())
 return p.stdout

def exists(args):
 return subprocess.run(['gcloud',*args,'--project='+PROJECT,'--format=value(name)'],capture_output=True).returncode==0
run(['services','enable','sts.googleapis.com','iamcredentials.googleapis.com'])
if not exists(['iam','service-accounts','describe',SA]):
 run(['iam','service-accounts','create','signal-vercel-production','--display-name=Signal Vercel production'])
if not exists(['iam','workload-identity-pools','describe','signal-vercel','--location=global']):
 run(['iam','workload-identity-pools','create','signal-vercel','--location=global','--display-name=Signal Vercel production'])
provider=['iam','workload-identity-pools','providers','describe','production','--workload-identity-pool=signal-vercel','--location=global']
if not exists(provider):
 run(['iam','workload-identity-pools','providers','create-oidc','production','--workload-identity-pool=signal-vercel','--location=global','--issuer-uri=https://oidc.vercel.com/mogcia-client','--attribute-mapping=google.subject=assertion.sub,attribute.project_id=assertion.project_id',"--attribute-condition=assertion.owner_id == 'team_n0n1JHLw2AtglSkecddx54Na' && assertion.project_id == 'prj_2d8Pf8t9JzMFnH5DOsBawcSxHAEB' && assertion.environment == 'production'"])
member='principalSet://iam.googleapis.com/projects/1034222802879/locations/global/workloadIdentityPools/signal-vercel/attribute.project_id/prj_2d8Pf8t9JzMFnH5DOsBawcSxHAEB'
run(['iam','service-accounts','add-iam-policy-binding',SA,'--member='+member,'--role=roles/iam.workloadIdentityUser'])
run(['iam','service-accounts','add-iam-policy-binding',SA,'--member=serviceAccount:'+SA,'--role=roles/iam.serviceAccountTokenCreator'])
run(['storage','buckets','add-iam-policy-binding','gs://signal-9b304-v2-staging-media','--member=serviceAccount:'+SA,'--role=roles/storage.objectUser'])
run(['kms','keys','add-iam-policy-binding','tokens','--keyring=signal-v2-staging','--location=asia-northeast1','--member=serviceAccount:'+SA,'--role=roles/cloudkms.cryptoKeyEncrypterDecrypter'])
run(['tasks','queues','add-iam-policy-binding','signal-v2-publish','--location=asia-northeast1','--member=serviceAccount:'+SA,'--role=roles/cloudtasks.enqueuer'])
run(['iam','service-accounts','add-iam-policy-binding','signal-v2-jobs@signal-9b304.iam.gserviceaccount.com','--member=serviceAccount:'+SA,'--role=roles/iam.serviceAccountUser'])
print(json.dumps({'configured':True,'serviceAccount':SA,'productionOnly':True,'privateKeysCreated':False}))
