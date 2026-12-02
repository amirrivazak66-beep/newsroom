import {test} from 'node:test';import assert from 'node:assert/strict';
import {normalizeEconomicTemplate,handleEconomicTemplate,loadSharedEconomicTemplate} from '../supabase/functions/_shared/economic-template.mjs';
import {buildEconomicPosterSvg} from '../supabase/functions/_shared/economic-poster.mjs';
const spec={background:'#FFFFFF',primary:'#0033AA',accent:'#D6AA4B',text:'#071426',photo_position:'bottom',photo_height:700,photo_radius:24,headline_align:'center'};
test('sample tokens are constrained; injected text/URLs and low contrast cannot reach the SVG',()=>{
 assert.deepEqual(normalizeEconomicTemplate({...spec,headline:'OLD SAMPLE TITLE',svg:'<script/>'}),spec);
 for(const change of [{primary:'url(https://evil)'},{photo_height:9000},{photo_position:'overlay'},{text:'#FFFFFF'}])assert.throws(()=>normalizeEconomicTemplate({...spec,...change}));
 const s=buildEconomicPosterSvg({title:'تیتر کامل خبر جدید',imageData:'data:image/png;base64,AAAA',template:spec});assert.match(s,/تیتر کامل خبر جدید/);assert.match(s,/#0033AA/);assert.match(s,/xMidYMid meet/);assert.ok(!s.includes('OLD SAMPLE TITLE'));
 const own=buildEconomicPosterSvg({title:'خبر',imageData:'data:image/png;base64,AAAA',template:spec,brand:{primary_color:'#22AA66',channel_tag:'@CustomerNews'}});assert.ok(!own.includes('#0033AA'));assert.ok(!own.includes('@RadinNews'));
});
function fixture(){
 let draft=null;const calls=[],tasks=[],writes=[];
 const db={rpc:async(name,args)=>{calls.push({name,args});return {data:{applied:true,revision:1}}},from(table){let filters={},patch=null;const q={select(){return q},eq(k,v){filters[k]=v;return q},upsert:async value=>{draft={...value};return {}},update(value){patch=value;return q},insert:async value=>{writes.push({table,value});return {}},maybeSingle:async()=>{let value=table==='economic_template_drafts'?draft:table==='telegram_assistants'?{telegram_user_id:filters.telegram_user_id,active:true,can_manage_economic_template:true}:null;const matches=value&&Object.entries(filters).every(([k,v])=>String(value[k])===String(v));if(patch){if(matches){Object.assign(value,patch);return {data:{actor_id:value.actor_id}}}return {data:null}}return {data:matches?{...value}:null}},then(resolve){if(draft&&table==='economic_template_drafts'&&Object.entries(filters).every(([k,v])=>String(draft[k])===String(v)))Object.assign(draft,patch);resolve({})}};return q}};
 const telegram=async(name,payload)=>{calls.push({name,payload});return {response:{ok:true},result:{ok:true,result:name==='getFile'?{file_path:'photos/sample.jpg'}:{message_id:42}}}};
 const params={db,telegram,answerCallback:async()=>{},staffIds:['1','2'],ownerIds:['1'],botToken:'test',geminiKey:'gemini',aiFetch:async()=>new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({...spec,old_caption:'discard me'})}]}}],usageMetadata:{promptTokenCount:20}})),waitUntil:p=>tasks.push(p)};
 const message=(extra={},id=2)=>({message:{chat:{id,type:'private'},from:{id},...extra}});
 return {params,calls,tasks,writes,message,getDraft:()=>draft};
}
test('manager and delegated assistant can start; unrelated users/groups cannot store a sample',async()=>{
 const f=fixture();assert.equal(await handleEconomicTemplate({...f.params,update:f.message({text:'/economic_template'},3)}),true);assert.equal(f.getDraft(),null);
 await handleEconomicTemplate({...f.params,update:{message:{chat:{id:2,type:'group'},from:{id:2},text:'/economic_template'}}});assert.equal(f.getDraft(),null);
 for(const id of [1,2]){await handleEconomicTemplate({...f.params,update:f.message({text:'/economic_template'},id)});assert.equal(f.getDraft().actor_id,id);assert.equal(f.getDraft().prompt_message_id,42);}
});
test('sample intake is private/reply bound, single claim, analyzed once and requires activation',async()=>{
 const f=fixture();await handleEconomicTemplate({...f.params,update:f.message({text:'/economic_template'})});
 assert.equal(await handleEconomicTemplate({...f.params,update:f.message({photo:[{file_id:'sample'}]})}),false);
 const oldFetch=globalThis.fetch;globalThis.fetch=async()=>new Response(new Uint8Array([255,216,255,...Array(24).fill(0)]));
 try{
  const update=f.message({photo:[{file_id:'sample',file_size:27}],reply_to_message:{message_id:42}});
  await handleEconomicTemplate({...f.params,update});await handleEconomicTemplate({...f.params,update});await Promise.all(f.tasks);
 }finally{globalThis.fetch=oldFetch;}
 assert.equal(f.tasks.length,1);assert.equal(f.getDraft().state,'review');assert.deepEqual(f.getDraft().spec,spec);assert.ok(!f.calls.some(c=>c.name==='activate_economic_template'));assert.equal(f.writes.filter(w=>w.table==='ai_usage_events').length,1);
 const token=f.getDraft().token;
 await handleEconomicTemplate({...f.params,update:{callback_query:{id:'cb',from:{id:2},data:'ect:apply:'+token,message:{chat:{id:2,type:'private'}}}}});
 assert.deepEqual(f.calls.find(c=>c.name==='activate_economic_template').args,{p_actor:2,p_token:token,p_owner:false});
});
test('trial accounts never receive the shared staff template',async()=>{
 const db={from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:null})})};assert.equal(await loadSharedEconomicTemplate(db,123,[]),null);
});
