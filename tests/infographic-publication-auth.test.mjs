import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../supabase/functions/radin-telegram-webhook/index.ts',import.meta.url),'utf8');
const block=stripTypeScriptTypes('(async()=>{'+source.slice(source.indexOf('    if(data.startsWith("infopub:"))'),source.indexOf('    const callbackAccount ='))+'})()');
const id='c8a5effe-74a7-4354-8084-1f323bd9cfaf';
test('only current staff in their own private chat may publish infographic snapshots',async()=>{
 for(const [staff,type,chatId,valid] of [[false,'private',100,false],[true,'group',100,false],[true,'private',200,false],[true,'private',100,true]]){
  let calls=0;const context={data:'infopub:'+id,callback:{id:'callback',message:{chat:{id:chatId,type},message_id:1}},isAdminCallback:staff,userId:'100',supabaseUrl:'https://project.example',db:{},answerCallback:async()=>{},publishInfographic:async args=>{calls++;assert.equal(args.publicationId,id);return {status:'sent',message:'ok'}},telegram:async()=>{},json:()=>({ok:true})};
  await vm.runInNewContext(block,context);assert.equal(calls,valid?1:0);
 }
});
test('publishing acknowledges promptly while a Telegram send is still pending',async()=>{
 let release;const waiting=new Promise(resolve=>release=resolve),tasks=[];
 const context={data:'infopub:'+id,callback:{id:'callback',message:{chat:{id:100,type:'private'},message_id:1}},isAdminCallback:true,userId:'100',supabaseUrl:'https://project.example',db:{},answerCallback:async()=>{},publishInfographic:async()=>{await waiting;return {status:'sent',message:'ok'}},EdgeRuntime:{waitUntil:task=>tasks.push(task)},telegram:async()=>{},json:value=>value};
 const result=await vm.runInNewContext(block,context);assert.equal(result.accepted,true);assert.equal(tasks.length,1);release();await Promise.all(tasks);
});
