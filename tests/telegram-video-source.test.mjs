import {test} from 'node:test';import assert from 'node:assert/strict';
import {videoPersianSource,telegramSubtitleOffer} from '../supabase/functions/_shared/telegram-video-source.mjs';import {cleanSubtitleVideo} from '../supabase/functions/_shared/subtitle-layout-source.mjs';
const id='10000000-0000-4000-8000-000000000001';const job={id,actor_id:123,state:'transcribing',source_kind:'telegram',source_file_id:'tg_file_id',source_path:'tg/123/'+id+'/source.mp4'};
const box=(t,b)=>{const a=Buffer.alloc(b.length+8);a.writeUInt32BE(a.length);a.write(t,4);b.copy(a,8);return a;};const bytes=box('moov',box('trak',box('mdia',box('hdlr',Buffer.concat([Buffer.alloc(8),Buffer.from('vide'),Buffer.alloc(4)])))));
const db=cache=>({storage:{from:()=>({download:async()=>({data:cache?new Blob([bytes]):null}),upload:async(path,b)=>{assert.equal(path,job.source_path);return {}}})}});
test('Telegram media is downloaded only after consent, bounded and cached privately',async()=>{
 let calls=0;const telegram=async(method,p)=>{calls++;assert.equal(method,'getFile');assert.equal(p.file_id,job.source_file_id);return {response:{ok:true},result:{ok:true,result:{file_path:'videos/file_123.mp4',file_size:bytes.length}}}};
 const result=await videoPersianSource({db:db(false),job,telegram,env:()=> 'test_token',fetcher:async(url,o)=>{assert.equal(url,'https://api.telegram.org/file/bottest_token/videos/file_123.mp4');assert.equal(o.redirect,'error');return new Response(bytes);}});assert.deepEqual(result,new Uint8Array(bytes));assert.equal(calls,1);
 await videoPersianSource({db:db(true),job,telegram:()=>{throw Error('cache must not getFile')}});
 for(const state of ['confirm','rendering'])await assert.rejects(videoPersianSource({db:db(false),job:{...job,state},telegram:()=>{throw Error('must not fetch')},env:()=> 'token'}),/video_source_unavailable/);
});
test('cross-actor paths, traversal, external URLs and oversized media cannot reach a downloader',async()=>{
 for(const path of ['https://evil.example/x','../token','videos/../secret','videos/file.mp4?token=x','videos/%2e%2e'])await assert.rejects(videoPersianSource({db:db(false),job,env:()=> 'token',telegram:async()=>({response:{ok:true},result:{ok:true,result:{file_path:path,file_size:100}}}),fetcher:()=>{throw Error('must not fetch')}}),/telegram_video_download_unavailable/);
 await assert.rejects(videoPersianSource({db:db(false),job:{...job,source_path:'tg/999/'+id+'/source.mp4'}}),/video_source_invalid/);
 await assert.rejects(videoPersianSource({db:db(false),job,env:()=> 'token',telegram:async()=>({response:{ok:true},result:{ok:true,result:{file_path:'videos/file.mp4',file_size:21*1024*1024}}}),fetcher:()=>{throw Error('no fetch')}}),/telegram_video_download_unavailable/);
});
test('Telegram intake offers consent and independent caption/no-subtitle choices',()=>{const p=telegramSubtitleOffer(id),data=p.reply_markup.inline_keyboard.flat().map(b=>b.callback_data);assert.deepEqual(data,['ig:fa:start:'+id,'processnews:'+id+':en','processnews:'+id+':ar','processnews:'+id+':none']);assert.ok(!data.some(s=>s.includes(':confirm:')));assert.match(p.text,/۱۸۰/);});
test('direct Telegram subtitle watermarking uses clean private output and actor-bound job',async()=>{
 const filters=[];const mock={from:()=>({select(){return this},eq(k,v){filters.push([k,v]);return this},maybeSingle:async()=>({data:{id,actor_id:123,state:'applied',style_revision:2,output_path:'subtitles/'+id+'/style-2.mp4'}})}),storage:{from:()=>({download:async()=>({data:new Blob([bytes])})})}};
 const r=await cleanSubtitleVideo(mock,{id:'news',telegram_chat_id:123,video_file_id:'translated',telegram_subtitle_job_id:id},'translated');assert.equal(r.jobId,id);assert.ok(filters.some(([k,v])=>k==='actor_id'&&v===123));assert.match(r.identity,/style-2.mp4$/);
});
