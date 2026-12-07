import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
for(const path of ['functions','deployments/current']){
 const src=readFileSync(new URL('../supabase/'+path+'/radin-telegram-webhook/index.ts',import.meta.url),'utf8');
 const a=src.indexOf('  const showScheduledQueue ='),b=src.indexOf('\n  const fillBotQueue =',a);
 const code=stripTypeScriptTypes(src.slice(a,b)+'\nshow=showScheduledQueue;');
 async function view(owner=false,error=false){
  const filters=[],sent=[],tables=[];
  const data=[{id:'manual',title:'خبر',scheduled_at:'2026-12-08T11:00:00Z',editorial_revision:1}];
  const q={then(resolve){return Promise.resolve(error?{error:'failure'}:{data}).then(resolve)}};
  for(const method of ['select','eq','is','not','neq','in','order','limit'])q[method]=(...args)=>{filters.push([method,...args]);return q;};
  const c={db:{from(table){tables.push(table);return q;}},telegram:async(m,p)=>{sent.push({m,p});return {result:{ok:true}}},requestIsOwner:owner,adminIds:['1','2'],show:null};
  vm.runInNewContext(code,c);await c.show(2);return {sent,filters,tables};
 }
 test(path+' dashboard selects only valid manual schedules with assistant isolation',async()=>{
  for(const owner of [false,true]){
   const r=await view(owner);
   assert.deepEqual(r.tables,['news_items']);assert.ok(r.filters.some(([m,k,v])=>m==='eq'&&k==='manual_schedule'&&v===true));
   assert.ok(r.filters.some(([m,k])=>m==='not'&&k==='scheduled_at'));
   assert.deepEqual([...r.filters.find(([m,k])=>m==='in'&&k==='telegram_chat_id')[2]],owner?['1','2']:['2']);
   assert.match(r.sent[0].p.text,/زمان‌بندی دستی/);
   assert.ok(r.sent[0].p.reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='ns:cancel:manual:1'));
   assert.ok(!r.sent[0].p.reply_markup.inline_keyboard.flat().some(b=>b.callback_data.startsWith('botqueue:publish')));
  }
 });
 test(path+' queue lookup failure is not presented as an empty queue',async()=>{const r=await view(false,true);assert.match(r.sent[0].p.text,/ناموفق/);});
}
