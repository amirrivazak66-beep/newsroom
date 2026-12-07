import test from 'node:test';
import assert from 'node:assert/strict';
import {handleInstagramProduction} from '../functions/_shared/instagram-production-bot.mjs';

const item = '11111111-1111-4111-8111-111111111111';
const job = '22222222-2222-4222-8222-222222222222';
const imported = '33333333-3333-4333-8333-333333333333';

async function run(action,{count=1,state='quoted',staff=[44],privateChat=true,suffix='',importedMedia=false}={}){
 const sends=[], calls=[];
 const options={db:{from(table){return {select(){return this;},eq(){return this;},async maybeSingle(){
  if(table==='ai_cost_settings')return {data:{fx_toman:300000}};
  if(table==='instagram_import_jobs')return {data:{media:Array(count).fill({})}};
  assert.equal(table,'news_items');
  return {data:{id:item,instagram_media:importedMedia?[]:Array(count).fill({}),instagram_import_id:importedMedia?imported:null,published:false,publication_state:'idle'}};
 }};}},telegram:async(_method,body)=>sends.push(body),answerCallback:async()=>{},
 staffIds:staff,update:{callback_query:{id:'query',from:{id:44},message:{chat:{id:44,type:privateChat?'private':'group'}},data:'igp:'+action+':'+(action==='status'?job:item)+suffix}},
 request:async b=>{calls.push(b);return {job:{id:job,item_id:item,state,output_count:state==='ready'?count:1,input_snapshot:{title:'نمونه',media:Array(count).fill({})},cap_usd:0.01}};}};
 assert.equal(await handleInstagramProduction(options),true);
 return {sends,calls,buttons:sends.flatMap(s=>s.reply_markup.inline_keyboard.flat().map(b=>b.callback_data))};
}

for (const count of [1,6,10]) test('single quote option for '+count+' source slides',async()=>{
 const r=await run('design',{count,importedMedia:count>1});
 assert.deepEqual(r.buttons,['igp:quote:'+item+':1','igp:menu:'+item]);
 assert.equal(r.calls.length,0);
});
test('more than ten slides reports limit without a quote',async()=>{
 const r=await run('design',{count:11,importedMedia:true});
 assert.match(r.sends[0].text,/حداکثر ۱۰/);
 assert.equal(r.calls.length,0);
});
test('stale album quote proposes one output and still requires explicit approval',async()=>{
 const r=await run('quote',{count:6,suffix:':6'});
 assert.deepEqual(r.calls,[{actor:44,action:'quote',id:item,count:1}]);
 assert.ok(r.buttons.includes('igp:read:'+job));
 assert.match(r.sends[0].text,/پوستر خروجی: 1/);
});
test('existing multi-output ready job keeps the original apply path',async()=>{
 const r=await run('status',{state:'ready',count:6});
 assert.equal(r.calls[0].action,'status');
 assert.ok(r.buttons.includes('igp:apply:'+job));
 assert.match(r.sends[0].text,/6 پوستر/);
});
test('unauthorized and non-private callbacks do not reach the worker',async()=>{
 for(const options of [{staff:[]},{privateChat:false}]){
  const r=await run('quote',{...options,suffix:':1'});
  assert.equal(r.calls.length,0);
  assert.equal(r.sends.length,0);
 }
});
