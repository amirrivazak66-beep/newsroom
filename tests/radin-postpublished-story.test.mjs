import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const path=new URL('../supabase/functions/radin-instagram-production/story-package-native.mjs',import.meta.url);
const body=readFileSync(path,'utf8');
const segment=body.slice(body.indexOf('function isManualStorySourceOutput'),body.indexOf('const palette')).replaceAll('export ','');
const pick=new Function("const NATIVE_POSTER_VERSION='native', RADIN_REPRODUCTION_SIGNATURE='امضای بازطراحی';"+segment+"\nreturn nativeStorySource;")();
const item={id:'article',telegram_chat_id:44,editorial_revision:3,review_status:'approved',instagram_media:[{file_id:'current'}]};
const job={state:'applied',item_id:'article',actor_id:44,source_revision:2,output_count:1,copy:{caption:'ترجمه و صفحه‌آرایی: تحریریهٔ پایگاه خبری رادین',posters:[{}]},outputs:[{type:'photo',file_id:'current',render_version:'user-approved-artwork-v1',sha256:'a'.repeat(64)}]};
test('paired approved translation is selectable before applying, queued and after publication',()=>{
 assert.equal(pick({...item,editorial_revision:2,published:false,review_status:'pending'},[{...job,state:'ready'}],44)?.state,'ready');
 for(const extras of [{published:false},{published:false,scheduled_at:'2026-12-08'},{published:true,telegram_message_id:467557}]){
  assert.equal(pick({...item,...extras},[job],44),job);
 }
});
test('caption wording cannot substitute for revision, actor or same poster receipt',()=>{
 assert.equal(pick(item,[{...job,source_revision:1}],44),null);
 assert.equal(pick(item,[job],45),null);
 assert.equal(pick({...item,instagram_media:[{file_id:'stale'}]},[job],44),null);
 assert.equal(pick({...item,review_status:'rejected'},[job],44),null);
});
test('a malformed signed artwork marker and unrelated native drafts still require evidence',()=>{
 assert.equal(pick(item,[{...job,outputs:[{...job.outputs[0],sha256:'no'}]}],44),null);
 assert.equal(pick(item,[{...job,outputs:[{...job.outputs[0],render_version:'native'}]}],44),null);
 const native={...job,copy:{...job.copy,caption:'متن\nامضای بازطراحی'},outputs:[{...job.outputs[0],render_version:'native'}]};
 assert.equal(pick(item,[native],44),native);
});
