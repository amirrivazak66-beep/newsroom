import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../supabase/functions/radin-telegram-webhook/index.ts',import.meta.url),'utf8');
const block=stripTypeScriptTypes('(async()=>{'+source.slice(source.indexOf('    if (data.startsWith("insta:export:"))'),source.indexOf('    if (data.startsWith("boterrors:"))'))+'})()');
const id='c8a5effe-74a7-4354-8084-1f323bd9cfaf';
for(const variant of [':0',':1',':2',':c'])test('Instagram package sends only a 9:16 reels cover '+variant,async()=>{
 const documents=[],messages=[];let payload;
 const host='https://example.supabase.co';const ctx={requestIsAssistant:false,data:'insta:export:'+id+variant,callback:{id:'callback',message:{chat:{id:100}}},supabaseUrl:host,webhookSecret:'mock-secret',botToken:'mock-token',userId:100,crypto,TextEncoder,Error,URL,AbortSignal,Uint8Array,Blob,FormData,console,json:x=>x,answerCallback:async()=>{},db:{from:()=>({insert:async()=>({})})},telegram:async(method,message)=>{messages.push(message);return{response:{ok:true},result:{ok:true}}},fetch:async(url,options)=>{url=String(url);
   if(url.includes('/functions/')){payload=JSON.parse(options.body);return new Response(JSON.stringify({ok:true,reel_cover_url:host+'/storage/v1/object/public/radin-graphics/test.png',caption:'متن کامل خبر'}));}
   if(url.includes('/storage/'))return new Response(new Uint8Array(200),{headers:{'content-type':'image/png'}});
   if(url.includes('/sendDocument')){documents.push(options.body);return new Response('{"ok":true}');}
   throw Error('Unexpected request');
 }};
 await vm.runInNewContext(block,ctx);
 assert.equal(payload.variant,variant===':c'?0:Number(variant.slice(1)));assert.equal(payload.mode,variant===':c'?'creative':'template');assert.equal(documents.length,1);
 assert.match(documents[0].get('caption'),/کاور ریلز/);assert.doesNotMatch(documents[0].get('caption'),/4:5|فید/);
 assert.equal(messages[0].reply_markup.inline_keyboard[0].length,3);
 for(const button of messages[0].reply_markup.inline_keyboard[0])assert.ok(button.callback_data.length<=64);
});

test('opening Instagram package only shows choices and never starts generation',async()=>{
 let requests=0;const messages=[];
 await vm.runInNewContext(block,{requestIsAssistant:false,data:'insta:export:'+id,callback:{id:'mock',message:{chat:{id:100}}},answerCallback:async()=>{},telegram:async(method,payload)=>messages.push(payload),json:x=>x,fetch:async()=>{requests++;throw Error('Must not generate before selection');}});
 assert.equal(requests,0);assert.equal(messages.length,1);const buttons=messages[0].reply_markup.inline_keyboard.flat();assert.equal(buttons.length,2);assert.equal(buttons[1].text,'کاور خلاقانه AI');assert.match(buttons[1].callback_data,/:c$/);
});
