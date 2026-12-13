import test from 'node:test';
import assert from 'node:assert/strict';
import {clearSignalSession,signalSessionCookies} from '../lib/logout-session';
function fixture(legacy=false){const values=new Map<string,string>(signalSessionCookies.map(name=>[name,name==='signal-kagimo-session'?'opaque-session':'value']));if(!legacy)values.delete('signal-kagimo-session');return {values,jar:{get:(name:string)=>values.has(name)?{value:values.get(name)!}:undefined,delete:(name:string)=>values.delete(name)}};}
test('email logout removes login, company and connection-flow cookies without depending on kagimo',async()=>{const {values,jar}=fixture();await clearSignalSession(jar,async()=>{throw Error('must not call')});assert.equal(values.size,0);});
test('legacy session is revoked and browser cookies are always cleared',async()=>{const {values,jar}=fixture(true);let revoked='';await clearSignalSession(jar,async token=>{revoked=token});assert.equal(revoked,'opaque-session');assert.equal(values.size,0);});
test('failed legacy revocation still clears browser credentials and reports failure',async()=>{const {values,jar}=fixture(true);await assert.rejects(clearSignalSession(jar,async()=>{throw Error('database unavailable')}));assert.equal(values.size,0);});
