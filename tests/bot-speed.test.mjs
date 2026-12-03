import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../supabase/functions/radin-telegram-webhook/index.ts',import.meta.url),'utf8');
const block=stripTypeScriptTypes('(async()=>{'+source.slice(source.indexOf('    if (data.startsWith("insta:export:"))'),source.indexOf('    if (data.startsWith("boterrors:"))'))+'})()');
const itemId='c8a5effe-74a7-4354-8084-1f323bd9cfaf';
function fixture({claimError}={}){
 const operations=new Set(),tasks=[];let calls=0,release;
 const waiting=new Promise(resolve=>release=resolve);
 const ctx={requestIsAssistant:false,crypto,TextEncoder,data:'insta:export:'+itemId+':c',callback:{id:'same-callback',message:{chat:{id:100}}},userId:'100',supabaseUrl:'https://example.supabase.co',webhookSecret:'mock',botToken:'mock',Error,URL,AbortSignal,Uint8Array,Blob,FormData,console,json:(value,status=200)=>({value,status}),answerCallback:async()=>{},telegram:async()=>({response:{ok:true},result:{ok:true}}),EdgeRuntime:{waitUntil:task=>tasks.push(task)},db:{from:()=>({insert:async record=>{if(claimError)return{error:{code:claimError}};if(record.id){if(operations.has(record.id))return{error:{code:'23505'}};operations.add(record.id);}return{};}})},fetch:async url=>{calls++;assert.match(String(url),/radin-instagram-export/);await waiting;return new Response(JSON.stringify({error:'mock completed failure'}),{status:503});}};
 return {ctx,tasks,release:()=>release(),calls:()=>calls};
}
test('webhook acknowledges while AI work remains pending; redelivery cannot start it twice',async()=>{
 const f=fixture();const first=await vm.runInNewContext(block,f.ctx);
 assert.equal(first.value.accepted,true);assert.equal(f.calls(),1);assert.equal(f.tasks.length,1);
 const again=await vm.runInNewContext(block,f.ctx);assert.equal(again.value.duplicate,true);assert.equal(f.calls(),1);
 f.release();await Promise.all(f.tasks);
});
test('request ledger failure refuses processing rather than running untracked AI',async()=>{
 const f=fixture({claimError:'08006'});const result=await vm.runInNewContext(block,f.ctx);
 assert.equal(result.status,503);assert.equal(f.calls(),0);assert.equal(f.tasks.length,0);
});
test('infographic callback routes to its isolated endpoint and retains durable duplicate protection',async()=>{
 const f=fixture();f.ctx.data='insta:export:'+itemId+':i';let target='';
 f.ctx.fetch=async url=>{target=String(url);return new Response(JSON.stringify({error:'mock'}),{status:503})};
 const response=await vm.runInNewContext(block,f.ctx);assert.equal(response.value.accepted,true);assert.match(target,/radin-infographic-export$/);
 const again=await vm.runInNewContext(block,f.ctx);assert.equal(again.value.duplicate,true);await Promise.all(f.tasks);
});
