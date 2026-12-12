import test from 'node:test';import assert from 'node:assert/strict';import {nativePollDelay} from '../lib/native-polling';
test('native login polling subtracts network time without overlapping requests or a tight retry loop',()=>{
 assert.equal(nativePollDelay(1000,false,1200),800);assert.equal(nativePollDelay(1000,true,1200),300);assert.equal(nativePollDelay(1000,true,3500),200);assert.equal(nativePollDelay(1000,false,3500),200);assert.equal(nativePollDelay(1000,false,900),1000);
});
