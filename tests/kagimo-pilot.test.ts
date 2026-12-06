import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotSubjectAllowed} from '../lib/kagimo';
import {intersectRole} from '../lib/kagimo-policy';
test('pilot only accepts an explicitly listed kagimo subject while enabled',()=>{
 const old={enabled:process.env.KAGIMO_PILOT_ENABLED,subjects:process.env.KAGIMO_PILOT_SUBJECTS};
 try{
  process.env.KAGIMO_PILOT_ENABLED='1';process.env.KAGIMO_PILOT_SUBJECTS='pilot';
  assert.equal(pilotSubjectAllowed('pilot'),true);assert.equal(pilotSubjectAllowed('other'),false);
  process.env.KAGIMO_PILOT_ENABLED='0';assert.equal(pilotSubjectAllowed('pilot'),false);
 }finally{for(const [key,value] of [['KAGIMO_PILOT_ENABLED',old.enabled],['KAGIMO_PILOT_SUBJECTS',old.subjects]]){if(value===undefined)delete process.env[key!];else process.env[key!]=value;}}
});
test('company owner never upgrades a local user to MOGCIA admin',()=>{
 assert.equal(intersectRole('viewer','owner'),'viewer');assert.equal(intersectRole('owner','owner'),'owner');
 assert.equal(intersectRole('admin','owner'),'admin');assert.equal(intersectRole('admin','viewer'),'viewer');
});
