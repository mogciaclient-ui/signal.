"""Read approved account metadata without displaying credentials."""
import json, subprocess, urllib.request
project='signal-9b304'
token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
url='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/socialAccounts/pVkQPynJehd5YiRXKlmR2uBBteG3--17841425912604279'
doc=json.load(urllib.request.urlopen(urllib.request.Request(url,headers={'Authorization':'Bearer '+token}))).get('fields',{})
allowed=['userId','username','platformAccountId','facebookPageId','facebookPageName','connectionStatus','tokenReference']
print(json.dumps({k:doc.get(k) for k in allowed},ensure_ascii=False))
