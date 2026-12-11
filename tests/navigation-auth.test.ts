import test from 'node:test';import assert from 'node:assert/strict';
import {AppError} from '../lib/model';import {kagimoSessionVerificationError} from '../lib/session-errors';import {requireRecentAuthentication,RecentAuthenticationRequired} from '../lib/recent-auth';
test('temporary kagimo refresh/network/database errors never masquerade as an expired login',()=>{
 for(const error of [new Error('Offline'),{code:'ECONNRESET'},{code:'OAUTH_RESPONSE_BODY_ERROR',error:'temporarily_unavailable'},{code:'OAUTH_RESPONSE_BODY_ERROR',error:'invalid_client'}])assert.equal(kagimoSessionVerificationError(error).status,503);
 for(const error of ['invalid_grant','invalid_token'])assert.equal(kagimoSessionVerificationError({code:'OAUTH_RESPONSE_BODY_ERROR',error}).status,401);
 const expired=new AppError(401,'Expired');assert.equal(kagimoSessionVerificationError(expired),expired);const revoked=new AppError(403,'Denied');assert.equal(kagimoSessionVerificationError(revoked),revoked);
});
test('important actions request fresh confirmation without ending a valid application session',()=>{
 const now=Date.now();requireRecentAuthentication({authAt:new Date(now-590000).toISOString()},now);
 assert.throws(()=>requireRecentAuthentication({authAt:new Date(now-600001).toISOString()},now),(e:unknown)=>e instanceof RecentAuthenticationRequired&&e.status===403&&e.code==='REAUTH_REQUIRED');
 assert.throws(()=>requireRecentAuthentication({authAt:'invalid'},now));
});
