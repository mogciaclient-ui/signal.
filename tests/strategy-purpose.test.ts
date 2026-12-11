import test from 'node:test';
import assert from 'node:assert/strict';
import {actionChoices} from '../lib/brand-design';
import {strategyGoalForPurpose} from '../lib/strategy-purpose';
import {selectionOptions} from '../lib/strategy-selections';
test('each purpose maps to a supported strategy goal without mixing recruiting and customer acquisition',()=>{
 for(const purpose of actionChoices)assert.ok(selectionOptions.goal.some(goal=>goal===strategyGoalForPurpose(purpose)));
 assert.equal(strategyGoalForPurpose('採用ページを見る'),'採用につなげる');
 assert.equal(strategyGoalForPurpose('応募する'),'採用につなげる');
 assert.equal(strategyGoalForPurpose('DMで相談する'),'問い合わせを増やす');
 assert.equal(strategyGoalForPurpose('予約する'),'来店・予約を増やす');
 assert.equal(strategyGoalForPurpose(''),'');
});
