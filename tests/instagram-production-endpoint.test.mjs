import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/radin-instagram-production/index.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,'')),id='10000000-0000-4000-8000-000000000001';
test('production endpoint verifies paired server credentials and staff; status/reused consent never starts a provider or renderer',async()=>{
 let handler,reads=0,rpcs=0,stages=0;const db={rpc:async()=>{rpcs++;return {data:{job:{id,state:'quoted',provider_receipt:{secret:'private'}} ,execute:'read',reused:true}}}};
 vm.runInNewContext(source,{createClient:()=>{reads++;return db},activeAssistantIds:async()=>['123'],executePosterRead:async()=>stages++,executePosterRender:async()=>stages++,budgetedAiFetch:()=>assert.fail('no paid request'),Deno:{serve:fn=>handler=fn,env:{get:k=>({SUPABASE_URL:'https://test',SUPABASE_SERVICE_ROLE_KEY:'server-key',TELEGRAM_WEBHOOK_SECRET:'secret'})[k]}},Response,Request,console});
 const send=(actor,headers={})=>handler(new Request('https://test/production',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify({actor,action:'status',id})}));
 assert.equal((await send(123)).status,401);assert.equal(reads,0);
 const auth={authorization:'Bearer server-key','x-radin-telegram-secret':'secret'};assert.equal((await send(999,auth)).status,403);assert.equal(rpcs,0);
 const r=await send(123,auth);assert.equal(r.status,200);assert.equal(stages,0);assert.equal(rpcs,1);assert.ok(!JSON.stringify(await r.json()).includes('private'));
});
