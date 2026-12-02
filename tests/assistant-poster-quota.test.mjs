import {test} from 'node:test';import assert from 'node:assert/strict';
import {guardedPosterRequest} from '../supabase/functions/_shared/assistant-poster-quota.mjs';
import {handleBudgetControls} from '../supabase/functions/_shared/budget-controls.mjs';
const options={method:'POST'};
async function run({allowed=true,fail=false,network=false,rejected=false}={}){const calls=[];let requests=0;const db={rpc:async(name,args)=>{calls.push({name,args});return name==='reserve_assistant_poster'?{data:{allowed,id:'slot-1',reason:'ai_budget_assistant_poster_limit'}}:{data:true}}};let error,result;
try{const r=await guardedPosterRequest(db,'item','https://api.openai.com/v1/images/edits',options,async()=>{requests++;if(fail)throw Error('ai_budget_daily_limit');if(network)throw Error('ai_provider_timeout');return new Response(JSON.stringify(rejected?{error:{message:'no'}}:{data:[{b64_json:'A'.repeat(1200)}],usage:{_radin_budget_id:'budget-1'}}),{status:rejected?400:200});});result=await r.json();}catch(e){error=e.message}return {calls,requests,error,result};}
test('exhausted poster quota blocks before any paid provider request',async()=>{const r=await run({allowed:false});assert.equal(r.requests,0);assert.equal(r.error,'ai_budget_assistant_poster_limit');});
test('one generated image consumes one slot; usage links avoid legacy double counting',async()=>{const r=await run();assert.equal(r.requests,1);assert.equal(r.calls[1].args.p_state,'succeeded');assert.equal(r.result.usage._radin_poster_slot,'slot-1');assert.equal(r.result.usage._radin_budget_id,'budget-1');});
test('monetary denial and explicit rejection release slots; unknown network outcomes remain held',async()=>{for(const scenario of [{fail:true,state:'failed'},{rejected:true,state:'failed'},{network:true,state:'unknown'}]){const r=await run(scenario);assert.equal(r.calls[1].args.p_state,scenario.state);}});
test('only private owner may adjust the poster quota; status displays the new count',async()=>{
 const calls=[],sent=[];const status={policy:{daily_usd:2,monthly_usd:30,assistant_daily_usd:1,max_retries:1,minimum_balance_usd:1,warning_percent:25},assistants:[]};
 const db={rpc:async(name,args)=>{calls.push({name,args});return {data:name==='set_assistant_poster_quota'?true:name==='assistant_poster_quota_status'?{daily_limit:30,assistants:[{id:2,used:14}]}:status}}};
 const p={db,ownerIds:['1'],telegram:async(name,body)=>sent.push(body),answerCallback:async()=>{}};
 await handleBudgetControls({...p,update:{message:{from:{id:2},chat:{id:2,type:'private'},text:'/budget set posters 100'}}});assert.equal(calls.length,0);
 await handleBudgetControls({...p,update:{message:{from:{id:1},chat:{id:1,type:'private'},text:'/budget set posters 30'}}});assert.equal(calls[0].name,'set_assistant_poster_quota');assert.equal(calls[0].args.p_limit,30);assert.match(sent.at(-1).text,/14 تولید\/رزرو از 30/);
});
