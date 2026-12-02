import {test} from 'node:test';import assert from 'node:assert/strict';
import {applyGenerationCancellations} from '../supabase/functions/_shared/generation-cancellation.mjs';
const id='c8a5effe-74a7-4354-8084-1f323bd9cfaf';
function fixture(rows=[{item_id:id}],error=null){const filters=[];return {filters,query:{not(...v){filters.push(v);return this}},db:{from(table){assert.equal(table,'bot_activity');return {select(){return this},eq(k,v){assert.equal(v,'generation_cancelled');return this},limit:async()=>({data:rows,error})}}}};}
test('automatic selection excludes only cancelled UUIDs; duplicates and unsafe values never enter filters',async()=>{const f=fixture([{item_id:id},{item_id:id},{item_id:"bad)"}]);const r=await applyGenerationCancellations(f.db,f.query,null);assert.equal(r.error,null);assert.deepEqual(f.filters,[['id','in','('+id+')']]);});
test('a new explicit per-item instruction remains possible without changing cancellation history',async()=>{const f=fixture();assert.equal((await applyGenerationCancellations(f.db,f.query,id)).query,f.query);assert.equal(f.filters.length,0);});
test('lookup error or truncation fails closed instead of retrying old cancelled stories',async()=>{for(const f of [fixture([],{}),fixture(Array(1001).fill({item_id:id}))])assert.equal((await applyGenerationCancellations(f.db,f.query,null)).query,null);});
