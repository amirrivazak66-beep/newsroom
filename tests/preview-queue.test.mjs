import {previewFailureMessage} from '../supabase/functions/_shared/ai-failures.mjs';
import {activeAssistantIds} from '../supabase/functions/_shared/assistant-access.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {test} from 'node:test';
const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/radin-preview-queue/index.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,''));
const job={item_id:'00000000-0000-0000-0000-000000000001',chat_id:111,lease_token:'lease',attempts:1};
function setup({fail=false,stale=false,idle=false,attempts=1,disposition=fail?(attempts>=2?'failed':'queued'):'complete',noticeStatus=200}={}){
 let handler,release;const background=[],rpc=[],calls=[];
 const work=new Promise(resolve=>{release=resolve;});
 const db={async rpc(name,args){rpc.push({name,args});return {data:name==='claim_radin_preview'?(idle?[]:[{...job,attempts}]):name==='finish_radin_preview_v2'?(stale?null:disposition):name==='verify_radin_cron_secret'?true:0,error:null};},from(table){if(table==='ai_budget_policy')return {select:()=>({eq:()=>({single:async()=>({data:{max_retries:1},error:null})})})};if(table==='telegram_assistants')return {select:()=>({eq:async()=>({data:[{telegram_user_id:222}],error:null})})};return {select:()=>({eq:()=>({maybeSingle:async()=>({data:{published:false,review_status:'pending'},error:null})})}),insert:async()=>({error:null})};}};
 vm.runInNewContext(source,{deliverBudgetAlerts:async()=>{},previewFailureMessage,activeAssistantIds,Deno:{env:{get:k=>({SUPABASE_URL:'https://project.example',SUPABASE_SERVICE_ROLE_KEY:'server-key',TELEGRAM_WEBHOOK_SECRET:'webhook-secret',BOT_TOKEN:'test-token'})[k]},serve:fn=>{handler=fn;}},createClient:()=>db,EdgeRuntime:{waitUntil:p=>background.push(p)},Request,Response,AbortSignal,console,fetch:async(url,options)=>{
  calls.push({url,body:JSON.parse(options.body)});
  if(url.endsWith('/radin-graphic-worker')){await work;return new Response(JSON.stringify(fail?{error:typeof fail==='string'?fail:'render failed'}:{results:[{id:job.item_id,ok:true}]}),{status:fail?500:200});}
  if(url.includes('api.telegram.org'))return new Response(JSON.stringify({ok:noticeStatus===200}),{status:noticeStatus});
  return new Response('{}');
 }});
 return {rpc,calls,release,background,invoke:(headers={authorization:'Bearer server-key','x-radin-telegram-secret':'webhook-secret'})=>handler(new Request('https://project.example/queue',{method:'POST',headers}))};
}
test('queue acknowledges before slow rendering finishes, then fills and wakes the next job',async()=>{
 const s=setup();const response=await s.invoke();assert.equal(response.status,202);
 assert.equal(s.rpc.some(x=>x.name==='finish_radin_preview_v2'),false);
 s.release();await Promise.all(s.background);
 assert.ok(s.rpc.some(x=>x.name==='finish_radin_preview_v2'&&x.args.p_lease==='lease'&&x.args.p_error===null));
 assert.equal(s.rpc.filter(x=>x.name==='fill_radin_publish_queue').length,2);assert.ok(s.rpc.find(x=>x.name==='fill_radin_publish_queue').args.p_admin_chat_ids.includes('222'));
 assert.ok(s.calls.some(x=>x.url.endsWith('/radin-preview-queue')));
});
test('render failure persists retry state without scheduling failed content',async()=>{
 const s=setup({fail:true});await s.invoke();s.release();await Promise.all(s.background);
 assert.equal(s.rpc.find(x=>x.name==='finish_radin_preview_v2').args.p_error,'render failed');
 assert.equal(s.rpc.filter(x=>x.name==='fill_radin_publish_queue').length,1);
});
test('stale worker does not continue the queue after losing its lease',async()=>{
 const s=setup({stale:true});await s.invoke();s.release();await Promise.all(s.background);
 assert.equal(s.calls.some(x=>x.url.endsWith('/radin-preview-queue')),false);
});
test('unauthorized requests cannot claim or schedule; cron accepts an idle queue',async()=>{
 const s=setup({idle:true});assert.equal((await s.invoke({})).status,401);assert.equal(s.rpc.length,0);
 assert.equal((await s.invoke({'x-radin-cron-secret':'valid-cron'})).status,200);
 assert.equal(s.background.length,1);
});

test('terminal economic failure sends a useful private photo instruction',async()=>{const s=setup({fail:'economic_source_image_required',attempts:1,disposition:'failed'});await s.invoke();s.release();await Promise.all(s.background);const notice=s.calls.find(c=>c.url.includes('api.telegram.org'));assert.ok(notice);assert.match(notice.body.text,/عکس خبر لازم است/);});

test('a later editorial request takes precedence and suppresses the stale failure notice',async()=>{
 const s=setup({fail:'economic_source_image_required',attempts:2,disposition:'queued'});
 await s.invoke();s.release();await Promise.all(s.background);
 assert.equal(s.calls.filter(c=>c.url.includes('api.telegram.org')).length,0);
 assert.ok(s.calls.some(c=>c.url.endsWith('/radin-preview-queue')));
});
test('a Telegram failure notice rejected with HTTP 429 does not block the rest of the queue',async()=>{
 const s=setup({fail:'economic_source_image_required',disposition:'failed',noticeStatus:429});
 await s.invoke();s.release();await Promise.all(s.background);
 assert.equal(s.calls.filter(c=>c.url.includes('api.telegram.org')).length,1);
 assert.ok(s.calls.some(c=>c.url.endsWith('/radin-preview-queue')));
});
