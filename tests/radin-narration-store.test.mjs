import test from 'node:test';
import assert from 'node:assert/strict';
import {narrationStore} from '../supabase/functions/_shared/radin-narration-store.mjs';
function fixture(data,error=null){
 const calls=[];const rec={then:(good,bad)=>Promise.resolve({data,error}).then(good,bad)};
 for(const key of ['select','match','update','insert','gt','eq','order','limit','maybeSingle']) rec[key]=(...args)=>{calls.push([key,...args]);return rec;};
 const db={from(name){calls.push(['from',name]);return rec;}};
 const q={id:'8f97954a-33ed-4db4-b0f5-a648ee22c321',actor:'18990',jobId:'a845f5fb-97a3-4f4a-a7f3-5308661e78d2',sourceRevision:1,styleRevision:3,sourceHash:'a'.repeat(64),characters:10,provider:'chosen',voice:'speaker1',tariffVersion:'v1',maxToman:1000,now:1000,expiresAt:2000};
 return {db,calls,q};
}
test('consent uses one exact quote-scoped conditional update',async()=>{
 const {db,calls,q}=fixture([{id:1}]);assert.equal(await narrationStore(db).claim(q),true);
 assert.deepEqual(calls.map(x=>x[0]),['from','update','match','gt','select']);
 const filters=calls[2][1];assert.equal(filters.actor,q.actor);assert.equal(filters.state,'offered');
 assert.equal(filters.source_hash,q.sourceHash);assert.equal(filters.provider,q.provider);
 assert.equal(filters.max_toman,q.maxToman);assert.equal(filters.expires_at,new Date(2000).toISOString());
 assert.deepEqual(calls[3],['gt','expires_at',new Date(1000).toISOString()]);
});
test('a concurrent or duplicate worker only proceeds when one queued row changed',async()=>{
 const {db,calls,q}=fixture([]);assert.equal(await narrationStore(db).claimGeneration(q),false);
 assert.equal(calls.find(x=>x[0]==='match')[1].state,'queued');
});
test('stored WAV cannot overwrite a prior artifact, or finish a different state',async()=>{
 const {db,calls,q}=fixture([{id:1}]);const bytes=new Uint8Array(64);let seen;
 const s=narrationStore(db,{stashWav:async v=>{seen=v;return true;}});
 assert.equal(await s.saveAudio({job:q,audio:{bytes}}),true);
 assert.equal(seen.path,'narration/'+q.id+'/original.wav');assert.equal(seen.upsert,false);
 assert.equal(calls.find(x=>x[0]==='match')[1].state,'generating');
});
