"""Move only PGP-encrypted DB passwords from MCP output into GCP secrets.

Private transport key stays local; decrypted passwords exist only in memory.
Run with the temporary migration venv (PGPy). No credentials in command args.
"""
import base64, json, os, pathlib, subprocess, sys, urllib.request, urllib.parse
import pgpy
from pgpy.constants import PubKeyAlgorithm, KeyFlags, HashAlgorithm, SymmetricKeyAlgorithm, CompressionAlgorithm

root = pathlib.Path(__file__).resolve().parents[1] / '.local'
keypath = root / 'supabase-transport-private.asc'
mode = sys.argv[1]
if mode == 'key':
    if not keypath.exists():
        key = pgpy.PGPKey.new(PubKeyAlgorithm.RSAEncryptOrSign, 3072)
        uid = pgpy.PGPUID.new('Signal staging migration transport')
        key.add_uid(uid, usage={KeyFlags.Certify,KeyFlags.Sign},
                    hashes=[HashAlgorithm.SHA256], ciphers=[SymmetricKeyAlgorithm.AES256],
                    compression=[CompressionAlgorithm.Uncompressed])
        subkey = pgpy.PGPKey.new(PubKeyAlgorithm.RSAEncryptOrSign, 3072)
        key.add_subkey(subkey, usage={KeyFlags.EncryptCommunications,KeyFlags.EncryptStorage})
        keypath.write_text(str(key)); os.chmod(keypath, 0o600)
    key, _ = pgpy.PGPKey.from_file(str(keypath))
    print(str(key.pubkey))
elif mode == 'store':
    config = json.loads((root/'supabase-target.json').read_text())
    if not config['poolerHost'].endswith('.pooler.supabase.com'):
        raise ValueError('Expected the verified Supabase session-pooler hostname')
    key, _ = pgpy.PGPKey.from_file(str(keypath))
    encrypted = json.loads((root/'supabase-encrypted-passwords.json').read_text())
    token = subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
    def api(path, data):
        req = urllib.request.Request('https://secretmanager.googleapis.com/v1/'+path,
                data=json.dumps(data).encode(), headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
        try:
            with urllib.request.urlopen(req) as response: return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code == 409: return None
            raise RuntimeError('Secret Manager request failed: '+str(error.code)) from None
    for item in encrypted:
        role = item['role_name']
        if role not in ['signal_v2_app','signal_v2_migrate']: raise ValueError('Unexpected role')
        message = pgpy.PGPMessage.from_blob(base64.b64decode(item['encrypted_password']))
        plaintext = key.decrypt(message).message
        password = plaintext.decode() if isinstance(plaintext,(bytes,bytearray)) else str(plaintext)
        if len(password)!=96 or any(c not in '0123456789abcdef' for c in password):
            raise ValueError('Invalid credential transport')
        url = 'postgresql://'+role+'.'+config['projectRef']+':'+urllib.parse.quote(password,safe='')+'@'+config['poolerHost']+':5432/postgres?sslmode=verify-full&sslrootcert=/var/run/db-ca/supabase.crt'
        secret = 'signal-v2-supabase-'+('runtime' if role=='signal_v2_app' else 'migration')
        parent = 'projects/signal-9b304'
        api(parent+'/secrets?secretId='+secret, {'replication':{'automatic':{}}})
        result = api(parent+'/secrets/'+secret+':addVersion', {'payload':{'data':base64.b64encode(url.encode()).decode()}})
        print(json.dumps({'secret':secret,'version':result['name'].split('/')[-1],'stored':True}))
else:
    raise ValueError('Invalid operation')
