import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
import {processInstagramImport} from '../supabase/functions/_shared/instagram-import.mjs';
const source=stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/radin-instagram-import/index.ts',import.meta.url),'utf8').replace(/^import .*;\n/gm,''));
test('import worker requires signed internal credentials even when a provider key exists',async()=>{
 let handler,reads=0;const db={from:()=>{reads++;return {select(){return this},eq(){return this},single:async()=>({data:{enabled:false}})}}};
 vm.runInNewContext(source,{fetch:async()=>new Response('{}',{status:200}),createClient:()=>db,processInstagramImport:async()=>{throw Error('must not process')},activeAssistantIds:async()=>[],Deno:{serve:fn=>handler=fn,env:{get:k=>({SUPABASE_URL:'https://project.example',SUPABASE_SERVICE_ROLE_KEY:'server-key',TELEGRAM_WEBHOOK_SECRET:'secret',APIFY_API_TOKEN:'provider',BOT_TOKEN:'bot'})[k]}},Request,Response,AbortSignal,console});
 const unauth=await handler(new Request('https://project.example/import',{method:'POST',body:'{}'}));assert.equal(unauth.status,401);assert.equal(reads,0);
 const disabled=await handler(new Request('https://project.example/import',{method:'POST',headers:{authorization:'Bearer server-key','x-radin-telegram-secret':'secret'},body:'{}'}));assert.equal((await disabled.json()).idle,true);assert.equal(reads,1);
 const check=await handler(new Request('https://project.example/import',{method:'POST',headers:{authorization:'Bearer server-key','x-radin-telegram-secret':'secret','x-radin-config-check':'instagram'},body:'{}'}));const state=await check.json();assert.equal(state.provider_valid,true);assert.equal(state.provider_configured,true);assert.equal(state.bot_configured,true);assert.ok(!JSON.stringify(state).includes('server-key'));assert.equal(reads,1);
});
test('ready import materializes once and offers choices privately, without generation or channel publication',async()=>{
 const id='10000000-0000-4000-8000-000000000001',calls=[],rpc=[];const media=[{index:0,type:'photo',file_id:'telegram_file_1',storage_path:'ig/123/'+id+'/0.jpg'}];const job={id,actor_id:123,state:'ready',post:{username:'allowed_news',caption:'این متن کامل خبر برای بررسی است.'},media};
 const dataFor=table=>table==='instagram_import_settings'?{enabled:true}:table==='instagram_import_jobs'?job:{id,telegram_chat_id:123,published:false,review_status:'pending',title:'تیتر خبر',instagram_media:media};
 const db={from:table=>({select(){return this},eq(){return this},single:async()=>({data:dataFor(table)}),maybeSingle:async()=>({data:dataFor(table)})}),rpc:async(name,args)=>{rpc.push({name,args});return {data:id}},storage:{from:()=>({createSignedUrl:async()=>({data:{signedUrl:'https://storage.example/signed.jpg'}})})}};
 await processInstagramImport({db,jobId:id,telegram:async(name,body)=>{calls.push({name,body});return {result:{ok:true}}},botToken:'test',providerKey:'configured'});
 assert.deepEqual(rpc.map(x=>x.name),['materialize_instagram_import']);assert.equal(calls.length,1);assert.equal(calls[0].body.chat_id,123);assert.equal(calls[0].name,'sendMessage');assert.ok(calls[0].body.reply_markup.inline_keyboard[0][0].callback_data.includes(':original'));
});
