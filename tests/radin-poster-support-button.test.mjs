import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleInstagramProduction as fn} from '../supabase/functions/_shared/instagram-production-bot.mjs';
const id='11111111-2222-4333-8444-555555555555', item='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
function env(o={}) {
 const calls=[], sql=[], events=[]; let provider=0;
 const job={id,item_id:item,source_revision:1,state:'failed',error_code:'poster_source_design_requires_rebuild',copy:{},...o.job};
 const news={id:item,editorial_revision:1,publication_state:'idle',review_status:'pending',published:false,scheduled_at:null,...o.news};
 const db={from(table){const where={};const q={select(){return q;},eq(k,v){where[k]=v;return q;},maybeSingle(){sql.push({table,where});return {data: table==='news_items'?news:o.notFound?null:job};},insert(e){assert.equal(table,'bot_activity');events.push(e);return {error:o.insertError??null};}};return q;}};
 const args={db,telegram:(method,x)=>{calls.push({method,...x});},answerCallback:()=>{},update:{callback_query:{id:'fixture',data:'igp:'+(o.action||'repair')+':'+id,from:{id:123},message:{chat:{type:o.chat||'private',id:123}}}},staffIds:o.staff??['123'],request:()=>{provider++;return {job};}};
 return {args,calls,events,sql,provider:()=>provider};
}
test('eligible poster registers existing same-title incident with no external workflow',async()=>{
 const x=env(); await fn(x.args);assert.equal(x.events.length,1);assert.equal(x.events[0].event_type,'instagram_poster_support_requested');assert.equal(x.events[0].item_id,item);
 assert.deepEqual(x.sql.map(s=>s.where),[{id,actor_id:123},{id:item,telegram_chat_id:'123'}]);assert.equal(x.provider(),0);
 assert.match(x.calls[0].text,/ثبت شد/);assert.match(x.calls[0].text,/هیچ خواندن پولی یا انتشاری/);
});
test('deduplication by job and revision',async()=>{
 const first=env(), z=env({insertError:{code:'23505'}});await fn(first.args);await fn(z.args);
 assert.equal(first.events[0].id,z.events[0].id);assert.match(z.calls[0].text,/قبلاً ثبت/);
});
test('group or unregistered staff cannot read or register',async()=>{
 for(const z of [env({chat:'group'}),env({staff:[]})]){await fn(z.args);assert.equal(z.sql.length,0);assert.equal(z.events.length,0);}
});
test('unknown, missing, published, scheduled and stale items cannot be registered',async()=>{
 for(const z of [env({job:{state:'unknown'}}),env({notFound:true}),env({news:{published:true}}),env({news:{scheduled_at:'2099-01-01'}}),env({news:{editorial_revision:2}})]){await fn(z.args);assert.equal(z.events.length,0);assert.equal(z.provider(),0);}
});
test('repeat safe actions shown on status only when valid',async()=>{
 for(const [job,expected] of [[{},true],[{state:'unknown'},false],[{copy:null},false]]) {
  const z=env({action:'status',job});await fn(z.args);
  assert.equal(z.calls[0].reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='igp:repair:'+id),expected);
 }
});
test('database failure is never reported as a successful ticket',async()=>{
 const z=env({insertError:{code:'50000'}});await fn(z.args);assert.match(z.calls[0].text,/ثبت پیگیری تأیید نشد/);
});
