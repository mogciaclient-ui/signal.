import test from 'node:test';
import assert from 'node:assert/strict';
import {requireSingleWorkspace,scopedKagimoAccess} from '../lib/kagimo-policy';
import {requireAssigned} from '../lib/operators';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
test('company-bound kagimo login cannot expose or select another locally authorized company',()=>{
 const local={operator:true,admin:true,canManageNotices:true,workspaces:[{id:A,name:'A社',role:'admin' as const},{id:B,name:'B社',role:'admin' as const}]};
 const access=scopedKagimoAccess(local,[{id:A,role:'owner'}]);
 assert.deepEqual(access.workspaces,[{id:A,name:'A社',role:'admin'}]);
 assert.equal(access.operator,false);assert.equal(access.admin,false);assert.equal(access.canManageNotices,false);
 assert.equal(requireAssigned(access,A),A);assert.throws(()=>requireAssigned(access,B));
 assert.throws(()=>scopedKagimoAccess(local,[{id:'unassigned',role:'owner'}]));
 assert.throws(()=>requireSingleWorkspace([]));assert.throws(()=>requireSingleWorkspace([{id:A,role:'owner'},{id:B,role:'owner'}]));
 assert.equal(scopedKagimoAccess(local,[{id:A,role:'viewer'}]).workspaces[0].role,'viewer');
});

test('only server-verified admin sessions retain MOGCIA company switching',async()=>{
 const {initialWorkspace}=await import('../lib/kagimo-policy');
 const local={operator:true,admin:true,canManageNotices:true,workspaces:[{id:A,name:'MOGCIA',role:'admin' as const},{id:B,name:'Client',role:'admin' as const}]};
 const grants=[{id:A,role:'owner' as const,adminScope:true as const},{id:B,role:'owner' as const}];
 const access=scopedKagimoAccess(local,grants);assert.equal(access.admin,true);assert.equal(access.operator,true);assert.equal(access.workspaces.length,2);assert.equal(requireAssigned(access,B),B);assert.equal(initialWorkspace(grants).id,A);
 assert.throws(()=>scopedKagimoAccess({...local,admin:false},grants));assert.throws(()=>scopedKagimoAccess(local,grants.map(({id,role})=>({id,role}))));
 assert.throws(()=>initialWorkspace([{id:A,role:'viewer',adminScope:true},{id:B,role:'owner'}]));
});
