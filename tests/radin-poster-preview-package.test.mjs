import test from 'node:test';
import assert from 'node:assert/strict';
import {posterPreviewPacket,attachPosterPreview,confirmPosterPreview} from '../supabase/functions/radin-instagram-production/poster-preview-package.mjs';

const job={id:'11111111-1111-4111-8111-111111111111',item_id:'22222222-2222-4222-8222-222222222222',output_count:1,copy:{caption:'کپشن کامل با ذکر منبع\nتحریریهٔ پایگاه خبری رادین'}};
const callbacks=p=>p.reply_markup.inline_keyboard.flat().map(b=>b.callback_data);
test('final image contains the exact caption and the standard single-item apply and status controls',()=>{
 const p=posterPreviewPacket(job);
 assert.equal(p.caption,job.copy.caption);
 assert.deepEqual(callbacks(p),['igp:apply:'+job.id,'igp:status:'+job.id]);
 const form=attachPosterPreview(new FormData(),p);
 assert.equal(form.get('caption'),p.caption);
 assert.deepEqual(JSON.parse(form.get('reply_markup')),p.reply_markup);
});
test('only an available matching story is displayed, and a partial album cannot be applied',()=>{
 assert.deepEqual(callbacks(posterPreviewPacket(job,{storyReady:true})),['igp:apply:'+job.id,'insta:export:'+job.item_id,'igp:status:'+job.id]);
 for(const n of [2,6,10]){
  const j={...job,output_count:n};
  assert.deepEqual(callbacks(posterPreviewPacket(j,{index:n-2,storyReady:true})),['igp:status:'+job.id]);
  assert.ok(callbacks(posterPreviewPacket(j,{index:n-1})).includes('igp:apply:'+job.id));
 }
});
test('long automatic copy is previewed explicitly, without changing the saved publish caption',()=>{
 const raw='خبر مهم '.repeat(190)+'پایان';
 const j={...job,copy:{caption:raw}};
 const p=posterPreviewPacket(j);
 assert.ok(Array.from(p.caption).length<=1024);
 assert.match(p.caption,/کپشن کامل/);
 assert.equal(j.copy.caption,raw);
});
test('approval binds the saved caption, and missing caption never yields a publishable packet',()=>{
 assert.throws(()=>posterPreviewPacket(job,{approvedCaption:'متن دیگری'}),/approved_artwork_caption_invalid/);
 assert.throws(()=>posterPreviewPacket({...job,copy:{}}),/poster_preview_caption_missing/);
 assert.throws(()=>posterPreviewPacket({...job,id:'unknown'}),/poster_preview_invalid/);
});
test('only exact private photo and caption receipts count as success',()=>{
 const p=posterPreviewPacket(job);
 const reply={chat:{type:'private',id:44},message_id:123,photo:[{file_id:'thumbnail'},{file_id:'full'}],caption:p.caption};
 assert.deepEqual(confirmPosterPreview(reply,'44',p),{file_id:'full',preview_id:123});
 for(const r of [{...reply,chat:{type:'channel',id:44}},{...reply,chat:{type:'private',id:45}},{...reply,caption:'دیگر'},{...reply,photo:[]},{...reply,message_id:null}]){
  assert.throws(()=>confirmPosterPreview(r,'44',p),/poster_preview_receipt_uncertain/);
 }
});
