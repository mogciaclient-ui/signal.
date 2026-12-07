import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import * as oidc from 'openid-client';
import {exchangeKagimo,kagimoLoginParameters} from '../lib/kagimo-oidc';
const issuer='http://localhost:43901';const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
function setup(changes:Record<string,unknown>={},signatureKey=privateKey){
 const config=new oidc.Configuration({issuer,token_endpoint:`${issuer}/token`,userinfo_endpoint:`${issuer}/me`,jwks_uri:`${issuer}/jwks`,id_token_signing_alg_values_supported:['RS256']},'signal',{token_endpoint_auth_method:'none'},oidc.None());
 oidc.allowInsecureRequests(config);oidc.enableNonRepudiationChecks(config);
 config[oidc.customFetch]=async(input,options)=>{
  const url=String(input);
  if(url.endsWith('/jwks'))return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256',use:'sig'}]});
  if(url.endsWith('/me'))return Response.json({sub:'person',email:'user@example.com',email_verified:true,organizations:[{id:'organization',name:'Org',role:'viewer'}]});
  assert.ok(url.endsWith('/token'));
  const body=new URLSearchParams(options?.body?.toString());assert.equal(body.get('code_verifier'),'test-verifier');
  const header=Buffer.from(JSON.stringify({alg:'RS256',kid:'test'})).toString('base64url');
  const now=Math.floor(Date.now()/1000),payload=Buffer.from(JSON.stringify({iss:issuer,sub:'person',aud:'signal',iat:now,exp:now+600,auth_time:now,nonce:'expected-nonce',...changes})).toString('base64url');
  const signature=sign('RSA-SHA256',Buffer.from(`${header}.${payload}`),signatureKey).toString('base64url');
  return Response.json({access_token:'access',refresh_token:'refresh',expires_in:600,token_type:'Bearer',id_token:`${header}.${payload}.${signature}`});
 };
 return config;
}
const callback=()=>new URL(`${issuer}/callback?code=authorization-code&state=expected-state&iss=${encodeURIComponent(issuer)}`);
const checks={state:'expected-state',nonce:'expected-nonce',verifier:'test-verifier'};
test('OIDC exchange validates signature, issuer, audience, nonce, auth_time and PKCE',async()=>{
 const result=await exchangeKagimo(setup(),callback(),checks);assert.equal(result.email,'user@example.com');assert.equal(result.claims.sub,'person');
});
test('OIDC exchange refuses mismatched state before redeeming a code',async()=>{
 await assert.rejects(()=>exchangeKagimo(setup(),callback(),{...checks,state:'wrong-state'}));
});
test('OIDC exchange refuses signed tokens for a different issuer, audience, nonce or stale auth_time',async()=>{
 for(const changes of [{iss:'https://attacker.example'},{aud:'different-client'},{nonce:'wrong-nonce'},{auth_time:Math.floor(Date.now()/1000)-700}]){
  await assert.rejects(()=>exchangeKagimo(setup(changes),callback(),checks));
 }
});
test('OIDC exchange refuses tokens with an invalid RSA signature',async()=>{
 const forged=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
 await assert.rejects(()=>exchangeKagimo(setup({},forged),callback(),checks));
});

test('recent kagimo authentication is reused while requesting offline access consent',async()=>{
 assert.deepEqual(kagimoLoginParameters(),{max_age:'600',prompt:'consent'});
 const authTime=Math.floor(Date.now()/1000)-300;
 const result=await exchangeKagimo(setup({auth_time:authTime}),callback(),checks);
 assert.equal(result.authTime,authTime);
});
test('future authentication times are refused',async()=>{
 await assert.rejects(()=>exchangeKagimo(setup({auth_time:Math.floor(Date.now()/1000)+120}),callback(),checks));
});
