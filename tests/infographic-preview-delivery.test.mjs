import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';
import {uploadStudioPreview,handleInfographicStudio} from '../supabase/functions/_shared/infographic-studio-bot.mjs';
const id='11111111-1111-4111-8111-111111111111',job={id,item_id:id,state:'ready',input_snapshot:{slides:[]},extraction:{title:'تیتر',slides:[],points:[],approved:true},output_url:'https://test.supabase.co/storage/v1/object/public/radin-graphics/infographics/'+id+'-'+'a'.repeat(32)+'.jpg',output_caption:'کپشن خروجی آماده'};
const db={storage:{from:bucket=>{assert.equal(bucket,'radin-graphics');return {download:async path=>{assert.match(path,/^infographics\//);return {data:new Blob([new Uint8Array([255,216,255,1])],{type:'image/jpeg'})}}}}}};
test('preview uploads stored image bytes directly, accepts only a confirmed Telegram receipt',async()=>{
 let calls=0;const r=await uploadStudioPreview({db,job,chatId:123,telegram:async(method,form)=>{calls++;assert.equal(method,'sendPhoto');assert.ok(form instanceof FormData);assert.equal(form.get('chat_id'),'123');assert.equal(form.get('photo').type,'image/jpeg');assert.equal(form.get('photo').size,4);return {response:{ok:true},result:{ok:true,result:{message_id:1234}}}}});assert.equal(r.ok,true);assert.equal(calls,1);
 for(const outcome of [{response:{ok:false},result:{ok:false}},{response:{ok:true},result:{ok:true}}]){assert.equal((await uploadStudioPreview({db,job,chatId:123,telegram:async()=>outcome})).ok,false);}
 assert.equal((await uploadStudioPreview({db,job,chatId:123,telegram:async()=>{throw Error('timeout')}})).reason,'delivery_uncertain');
 assert.equal((await uploadStudioPreview({db,job:{...job,output_url:'https://evil.example/another-bucket/file.jpg'},chatId:123,telegram:()=>{throw Error('must not send')}})).reason,'invalid_image_path');
});
test('caption and publication button appear only after photo delivery, with no paid or publication calls',async()=>{
 for(const delivered of [false,true]){const sent=[];let prepare=0;await handleInfographicStudio({db,telegram:async(method,body)=>{sent.push({method,body});return {response:{ok:delivered},result:{ok:delivered,result:delivered?{message_id:55}:undefined}}},answerCallback:async()=>{},update:{callback_query:{id:'cb',from:{id:123},data:'igf:status:'+id,message:{chat:{id:123,type:'private'}}}},staffIds:['123'],ownerIds:[],api:async payload=>{assert.equal(payload.action,'status');return {job}},preparePublication:async()=>{prepare++;return null}});assert.equal(sent.filter(s=>s.method==='sendPhoto').length,1);assert.equal(sent.some(s=>s.body.text===job.output_caption),delivered);assert.equal(prepare,delivered?1:0);if(!delivered)assert.ok(sent.some(s=>s.body.text?.includes('تحویل عکس تأیید نشد')));}
});
test('production Telegram adapter preserves multipart bytes and JSON messages',async()=>{
 const s=readFileSync(new URL('../supabase/functions/radin-telegram-webhook/index.ts',import.meta.url),'utf8'),start=s.indexOf('  const telegram = async'),end=s.indexOf('  let requestIsOwner',start),calls=[];
 const telegram=vm.runInNewContext(stripTypeScriptTypes(s.slice(start,end))+'\ntelegram',{FormData,botToken:'test',AbortSignal,console,fetch:async(url,options)=>{calls.push(options);return Response.json({ok:true,result:{message_id:1}})}});
 const form=new FormData();form.set('photo',new Blob(['bytes']),'banner.jpg');await telegram('sendPhoto',form);assert.equal(calls[0].body,form);assert.equal(calls[0].headers,undefined);
 await telegram('sendMessage',{text:'hello'});assert.equal(calls[1].headers['content-type'],'application/json');assert.equal(JSON.parse(calls[1].body).text,'hello');
});
