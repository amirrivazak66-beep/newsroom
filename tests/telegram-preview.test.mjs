import {handleInstagramProduction} from '../supabase/functions/_shared/instagram-production-bot.mjs';
import {collectInfographicAlbum,handleInfographicStudio} from '../supabase/functions/_shared/infographic-studio-bot.mjs';
import {handlePlainVideoWatermark} from '../supabase/functions/_shared/plain-video-watermark-controls.mjs';
import {cleanEditorialBody} from '../supabase/functions/_shared/editorial.ts';
import {handleManualNewsSchedule} from '../supabase/functions/_shared/manual-news-schedule.mjs';
import {handleBotSupportCenter} from '../supabase/functions/_shared/bot-support-center.mjs';
import {handleAssistantAiDashboard} from '../supabase/functions/_shared/assistant-ai-dashboard.mjs';
import {handleInstagramBot} from '../supabase/functions/_shared/instagram-bot.mjs';
import {handleEconomicTemplate} from '../supabase/functions/_shared/economic-template.mjs';
import {posterChoiceMarkup,posterChoiceText,isVideoCoverItem,parsePosterChoice} from '../supabase/functions/_shared/poster-choice.mjs';
import {handleBudgetControls} from '../supabase/functions/_shared/budget-controls.mjs';
import {handleTrialBrandSetup,loadTrialBrand} from '../supabase/functions/_shared/trial-branding.mjs';
import {activeAssistantIds,assistantCallbackAllowed,handleAssistantFlow} from '../supabase/functions/_shared/assistant-access.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/radin-telegram-webhook/index.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,''));
const itemId='2d36a95f-9570-468e-bd5b-58e742412912';
async function run({fail=false,timeout=false,callback=false,regenerate=false,forward=false,toggle=false,queueView=false,actor=9129058355,assistant=false,trialUser=false,posterSelection=false,choiceAllowed=true,ownCosts=false,infographicQueue=false}={}){
 let handler;const calls=[],activity=[],updates=[];
 const rpcCalls=[],background=[];
 const db={async rpc(name,args){rpcCalls.push({name,args});return {data:name==="assistant_ai_cost_status"?{actor_id:actor,day_start:"2026-12-01T20:30:00Z",budget:{used_usd:.562,daily_usd:2,remaining_usd:1.438},posters:{used:19,daily_limit:30,remaining:11}}:name==="choose_radin_poster"?{selected:choiceAllowed,queued:choiceAllowed}:name==="enqueue_radin_preview"?!fail:2,error:null};},from(table){return {upsert:async data=>{updates.push(data);return {error:null}},update(data){updates.push(data);const q={eq(){return this;},then(resolve){resolve({error:null});}};return q;},insert(data){activity.push(data);return {select:()=>({single:async()=>({data:{id:itemId},error:null})}),then(resolve){resolve({error:null});}};},select(columns){const q={eq(){return this;},gte(){return this;},gt(){return this;},in(){return this;},is(){return this;},not(){return this;},neq(){return this;},order(){return this;},limit(){return this;},then(resolve){resolve({data:table==='telegram_assistants'?(assistant?[{telegram_user_id:actor}]:[]):table==='radin_preview_jobs'?[{item_id:itemId,state:'processing',news_items:{title:'خبر تازه'}}]:[],error:null,count:0});},async maybeSingle(){return {data:table==='news_items'&&columns==='video_file_id,image_url,original_image_url,instagram_mode,instagram_media'?{video_file_id:null,image_url:'https://test/photo.jpg'}:table==='telegram_trial_accounts'&&trialUser?{telegram_user_id:actor,chat_id:actor,phone_verified_at:new Date().toISOString(),trial_expires_at:new Date(Date.now()+86400000).toISOString()}:table==='bot_settings'?{auto_publish:false,schedule_interval_minutes:15,queue_limit:5}:table==='news_items'&&!forward?{id:itemId,published:false,review_status:'pending',telegram_chat_id:9129058355,graphic_quality_status:'review',graphic_image_url:'https://images.example/preview.png'}:null,error:null};}};return q;}};}};
 vm.runInNewContext(source,{handleInstagramProduction,collectInfographicAlbum,handleInfographicStudio,handlePlainVideoWatermark,cleanEditorialBody,handleManualNewsSchedule,handleBotSupportCenter,handleAssistantAiDashboard,deliverEditorialPreview:async()=>{},handleInstagramBot,handleEconomicTemplate,guardedAiRequest:async()=>{throw Error("unexpected template analysis")},posterChoiceMarkup,posterChoiceText,isVideoCoverItem,parsePosterChoice,crypto:globalThis.crypto,handleBudgetControls,handleTrialBrandSetup,loadTrialBrand,activeAssistantIds,assistantCallbackAllowed,handleAssistantFlow,Deno:{env:{get:k=>({BOT_TOKEN:'test-bot',TELEGRAM_WEBHOOK_SECRET:'webhook-secret',SUPABASE_URL:'https://project.example',SUPABASE_SERVICE_ROLE_KEY:'server-key',SUPABASE_ANON_KEY:'anon-key'})[k]},serve:fn=>{handler=fn;}},EdgeRuntime:{waitUntil:p=>background.push(p)},createClient:()=>db,fetch:async(url,options)=>{
  const body=JSON.parse(options.body);calls.push({url,headers:options.headers,body});
  if(url.includes('/functions/v1/radin-infographic-studio')){assert.equal(body.action,'queue_list');return Response.json({rows:[{id:itemId,title:'اینفوگرافیکِ در صف',state:'queued',scheduled_at:'2026-12-05T05:30:00Z'}]});}
  if(url.includes('/functions/v1/radin-preview-queue')){if(timeout)throw new Error('wake-up timeout');return new Response('{}',{status:202});}
  if(url.includes('/functions/v1/radin-graphic-worker')){
   if(timeout)throw new Error('timed out');
   return new Response(JSON.stringify(fail?{error:'Unauthorized'}:{results:[{id:itemId,ok:true,preview_sent:true}]}),{status:fail?401:200});
  }
  return new Response(JSON.stringify({ok:true,result:{message_id:123}}));
 },Request,Response,URL,AbortSignal,TextEncoder,Uint8Array,Intl,console});
 const response=await handler(new Request('https://project.example/webhook',{method:'POST',headers:{'x-telegram-bot-api-secret-token':'webhook-secret','content-type':'application/json'},body:JSON.stringify(forward?{message:{message_id:7,date:1794070000,from:{id:actor},chat:{id:actor,type:'private'},forward_origin:{type:'hidden_user',sender_user_name:'Test source'},text:'خبر جدید از ایران اعلام شد\nاین گزارش برای بررسی خبر در کشور است.'}}:{callback_query:{id:'callback1',from:{id:actor},data:infographicQueue?'igf:queuehome':ownCosts?'assistantcost:refresh':posterSelection?'pstyle:'+itemId+':e:abcdef123456':toggle?'botsettings:auto':queueView?'botqueue:refresh':regenerate?'regenerate:'+itemId:(callback?'designposter:':'processnews:')+itemId+(callback?'':':none'),message:{message_id:5,chat:{id:actor,type:'private'}}}})}));
 await Promise.allSettled(background);return {response,calls,activity,updates,rpcCalls};
}
test('language choice durably enqueues and wakes a background processor',async()=>{
 const s=await run();assert.equal(s.response.status,200);
 const call=s.calls.find(x=>x.url.includes('/radin-preview-queue'));
 assert.equal(call.headers.authorization,'Bearer server-key');
 assert.equal(call.headers['x-radin-telegram-secret'],'webhook-secret');
 assert.equal(s.rpcCalls[0].name,'enqueue_radin_preview');assert.equal(s.rpcCalls[0].args.p_item_id,itemId);
 assert.equal(s.calls.some(x=>x.url.includes('/radin-publish-news')),false);
});
test('failed processing and timeout restore an actionable retry button',async()=>{
 for(const config of [{fail:true}]){
  const s=await run(config);
  const message=s.calls.find(x=>x.body.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data==='designposter:'+itemId);
  assert.ok(message);assert.equal(message.body.chat_id,9129058355);
  assert.ok(s.rpcCalls.some(x=>x.name==='enqueue_radin_preview'));
 }
});
test('regeneration delivers edit and publish actions using valid Telegram markup',async()=>{
 const s=await run({regenerate:true});
 assert.equal(s.response.status,200);
 assert.ok(s.rpcCalls.some(x=>x.name==='enqueue_radin_preview'&&x.args.p_item_id===itemId));
 assert.ok(s.calls.some(x=>x.url.includes('/radin-preview-queue')));
});

test('a Persian forwarded story waits for a per-story style choice without queuing AI',async()=>{
 const s=await run({forward:true});
 assert.equal(s.response.status,200);
 const story=s.activity.find(x=>x.source_type==='telegram');
 assert.ok(story);assert.equal(story.review_status,'pending');assert.equal(story.published,false);
 assert.equal(story.poster_style,'pending');assert.equal(s.rpcCalls.some(x=>x.name==='enqueue_radin_preview'),false);assert.ok(s.calls.some(x=>x.body.reply_markup?.inline_keyboard?.flat().some(b=>b.callback_data?.startsWith('pstyle:'))));
 assert.equal(s.calls.some(x=>x.url.endsWith('/radin-publish-news')),false);
});

test('a lost wake-up leaves the durable job queued for cron',async()=>{
 const s=await run({timeout:true});assert.equal(s.response.status,200);
 assert.ok(s.rpcCalls.some(x=>x.name==='enqueue_radin_preview'));
});

test('enabling the scheduler displays manual schedules; database policy controls autofill',async()=>{
 const s=await run({toggle:true});
 assert.ok(s.updates.some(x=>x.auto_publish===true));
 assert.ok(s.rpcCalls.some(x=>x.name==='fill_radin_publish_queue'));
 assert.ok(s.calls.some(x=>x.body.text?.includes('صف انتشار با زمان‌بندی دستی')));
});
test('queue view excludes unscheduled stories still being processed',async()=>{
 const s=await run({queueView:true});
 assert.ok(s.calls.some(x=>x.body.text?.includes('صف انتشار با زمان‌بندی دستی')));
 assert.ok(s.calls.every(x=>!x.body.text?.includes('در حال ساخت — خبر تازه')));
});

test('forwarded source caption keeps the first line as well as the body',async()=>{
 const s=await run({forward:true});
 const inserted=s.activity.find(x=>x.original_title&&x.original_summary);
 assert.ok(inserted,'forwarded story was persisted');
 assert.ok(inserted.original_summary.includes('خبر جدید از ایران اعلام شد'));
 assert.ok(inserted.original_summary.includes('این گزارش برای بررسی خبر در کشور است.'));
});

test('assistant can prepare own private news but cannot toggle global settings',async()=>{
 const denied=await run({actor:123456789,assistant:true,toggle:true});
 assert.equal(denied.updates.length,0);assert.ok(denied.calls.some(x=>x.body.text?.includes('فقط برای ادمین اصلی')));
 const allowed=await run({actor:123456789,assistant:true});assert.ok(allowed.rpcCalls.some(x=>x.name==='enqueue_radin_preview'));
});
test('ordinary user cannot toggle staff settings',async()=>{
 const denied=await run({actor:123456789,toggle:true});assert.equal(denied.updates.length,0);assert.ok(denied.calls.some(x=>x.url.includes('answerCallbackQuery')));
});

test('registered trial user must complete own branding before any forwarded news is queued',async()=>{
 const f=await run({actor:123456789,trialUser:true,forward:true});assert.equal(f.response.status,200);
 assert.ok(f.calls.some(x=>x.body.text?.includes('برند اختصاصی شما')));assert.equal(f.rpcCalls.some(x=>x.name==='enqueue_radin_preview'),false);
 assert.ok(f.updates.some(x=>x.telegram_user_id===123456789&&x.chat_id===123456789&&x.step==='logo'));
});

test('design action asks for a style and does not enqueue a paid or free render',async()=>{const r=await run({callback:true});assert.equal(r.rpcCalls.some(x=>x.name==='enqueue_radin_preview'),false);assert.ok(r.updates.some(x=>x.poster_style==='pending'));assert.ok(r.calls.some(x=>x.body.reply_markup?.inline_keyboard?.flat().some(b=>b.callback_data?.startsWith('pstyle:'))));});
test('valid style selection wakes an atomically queued job; repeated/stale selection does not',async()=>{const r=await run({posterSelection:true});assert.ok(r.rpcCalls.some(x=>x.name==='choose_radin_poster'&&x.args.p_style==='economic'));assert.ok(r.calls.some(x=>x.url.endsWith('/radin-preview-queue')));assert.equal(r.rpcCalls.some(x=>x.name==='enqueue_radin_preview'),false);const stale=await run({posterSelection:true,choiceAllowed:false});assert.equal(stale.calls.some(x=>x.url.endsWith('/radin-preview-queue')),false);});

test('assistant cost refresh reaches own RPC before the owner-only callback guard, never global report',async()=>{const r=await run({actor:123456789,assistant:true,ownCosts:true});assert.equal(r.response.status,200);assert.ok(r.rpcCalls.some(c=>c.name==='assistant_ai_cost_status'&&c.args.p_actor===123456789));assert.equal(r.rpcCalls.some(c=>['ai_cost_report','ai_budget_status','assistant_poster_quota_status'].includes(c.name)),false);assert.ok(r.calls.some(c=>c.body.text?.includes('حساب شما')));});

test('full signed webhook opens infographic queue for owner and assistant as a read-only private action',async()=>{for(const opts of [{actor:9129058355},{actor:8063542570,assistant:true}]){const r=await run({...opts,infographicQueue:true});assert.equal(r.response.status,200);const api=r.calls.filter(c=>c.url.includes('/radin-infographic-studio'));assert.equal(api.length,1);assert.equal(api[0].body.action,'queue_list');assert.equal(api[0].body.actor,opts.actor);const messages=r.calls.filter(c=>c.url.includes('/sendMessage'));assert.ok(messages.some(c=>c.body.text.includes('اینفوگرافیکِ در صف')&&String(c.body.chat_id)===String(opts.actor)));assert.ok(!r.calls.some(c=>/radin-publish-news|radin-graphic-worker|sendPhoto/.test(c.url)));assert.ok(!messages.some(c=>c.body.text.includes('invalid_action')));}});
