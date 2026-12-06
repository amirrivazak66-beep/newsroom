import {test} from 'node:test';import assert from 'node:assert/strict';
import {handleBudgetControls} from '../supabase/functions/_shared/budget-controls.mjs';
import {guardedAiRequest} from '../supabase/functions/_shared/ai-budget-guard.mjs';
test('budget denial never calls paid provider',async()=>{let calls=0;await assert.rejects(guardedAiRequest({rpc:async()=>({data:{allowed:false,reason:'ai_budget_daily_limit'}})},'id','https://api.openai.com/v1/images/generations',{}, {fetcher:async()=>{calls++}}),/daily_limit/);assert.equal(calls,0);});
test('provider usage carries reservation identity for one-time settlement',async()=>{const result=await guardedAiRequest({rpc:async()=>({data:{allowed:true,id:'reservation'}})},'id','https://api.openai.com/v1/images/generations',{}, {fetcher:async()=>new Response(JSON.stringify({data:[],usage:{total_tokens:5}}))});assert.equal((await result.json()).usage._radin_budget_id,'reservation');});
test('non-owner and group owner cannot read or change budget',async()=>{for(const [actor,type]of [['2','private'],['1','group']]){let calls=0;assert.equal(await handleBudgetControls({db:{rpc:async()=>{calls++}},telegram:async()=>{},answerCallback:async()=>{},ownerIds:['1'],update:{message:{from:{id:actor},chat:{id:actor,type},text:'/budget set daily 999'}}}),true);assert.equal(calls,0);}});
test('owner can allocate active-assistant budget through protected server RPC',async()=>{const calls=[];const status={policy:{daily_usd:1,monthly_usd:30,assistant_daily_usd:1,max_retries:1,minimum_balance_usd:1,warning_percent:25},daily_spent:0,monthly_spent:0,remaining_usd:6,assistants:[]};await handleBudgetControls({db:{rpc:async(name,args)=>{calls.push({name,args});return {data:status}}},telegram:async()=>{},answerCallback:async()=>{},ownerIds:['1'],update:{message:{from:{id:1},chat:{id:1,type:'private'},text:'/budget assistant 12345 2'}}});assert.equal(calls[0].args.p_assistant,12345);assert.equal(calls[0].args.p_value,2);});
test('provider rejection releases hold while network uncertainty remains reserved',async()=>{
 for(const network of [false,true]){const calls=[];const db={rpc:async(name,args)=>{calls.push({name,args});return {data:{allowed:true,id:'reservation'}}}};
 const work=guardedAiRequest(db,'id','https://api.openai.com/v1/images/generations',{}, {fetcher:async()=>{if(network)throw Error('timeout');return new Response(JSON.stringify({error:{code:'insufficient_quota'}}),{status:429})}});
 if(network)await assert.rejects(work,/timeout/);else await work;
 assert.equal(calls.find(c=>c.name==='finish_ai_budget').args.p_state,network?'unknown':'failed');
 }
});
test('owner budget menu button opens clickable controls without changing budget',async()=>{const calls=[],messages=[],status={policy:{daily_usd:2,monthly_usd:30,assistant_daily_usd:2,max_retries:1,minimum_balance_usd:1,warning_percent:25},daily_spent:0,monthly_spent:0,remaining_usd:6,assistants:[]};await handleBudgetControls({db:{rpc:async(name,args)=>{calls.push({name,args});return {data:name==='assistant_poster_quota_status'?{daily_limit:30,assistants:[]}:status}}},telegram:async(n,p)=>messages.push(p),answerCallback:async()=>{},ownerIds:['1'],update:{message:{from:{id:1},chat:{id:1,type:'private'},text:'💰 بودجه /budget'}}});assert.deepEqual(calls.map(c=>c.name),['ai_budget_status','assistant_poster_quota_status']);const buttons=messages[0].reply_markup.inline_keyboard.flat();for(const key of ['daily','monthly','assistant','posters','retries','minimum','warning'])assert.ok(buttons.some(b=>b.callback_data==='botbudget:edit:'+key));assert.ok(buttons.some(b=>b.callback_data==='botbudget:assistants'));});
test('forged owner-only budget menu button cannot expose budget to an assistant',async()=>{let calls=0;await handleBudgetControls({db:{rpc:()=>calls++},telegram:async()=>{},answerCallback:async()=>{},ownerIds:['1'],update:{message:{from:{id:2},chat:{id:2,type:'private'},text:'💰 بودجه /budget'}}});assert.equal(calls,0)});
test('poster Responses calls use the OpenAI text budget without changing research defaults',async()=>{
 const url='https://api.openai.com/v1/responses';
 const providers=[];
 const db={rpc:async(name,input)=>{
  assert.equal(name,'reserve_ai_budget');
  assert.equal(input.p_kind,'text');
  providers.push(input.p_provider);
  return input.p_provider==='openai'
   ? {data:{allowed:true,id:'poster-reservation'}}
   : {data:{allowed:false,reason:'ai_budget_minimum_balance'}};
 }};
 let paidCalls=0;
 const fetcher=async()=>{paidCalls++;return Response.json({usage:{total_tokens:5}});};
 await assert.rejects(guardedAiRequest(db,'item',url,{}, {fetcher}),/minimum_balance/);
 const result=await guardedAiRequest(db,'item',url,{}, {fetcher,budgetProvider:'openai'});
 assert.equal((await result.json()).usage._radin_budget_id,'poster-reservation');
 assert.deepEqual(providers,['research','openai']);
 assert.equal(paidCalls,1);
});
