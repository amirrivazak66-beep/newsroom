import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {SUBTITLE_STYLE_DEFAULT,subtitleStyle,subtitleEditedContent,subtitleStyledPath} from '../supabase/functions/_shared/subtitle-style.mjs';
import {subtitleSvg} from '../supabase/functions/_shared/video-persian-render.mjs';
import {handleSubtitleSettings} from '../supabase/functions/_shared/subtitle-settings-bot.mjs';
import {PGlite} from '@electric-sql/pglite';
const id='10000000-0000-4000-8000-000000000001';
test('safe appearance rejects injected attributes and arbitrary fonts; default remains unchanged',()=>{
 assert.deepEqual(subtitleStyle(),SUBTITLE_STYLE_DEFAULT);for(const s of [{color:'red" onload="evil'},{font:'https://evil/font'},{position:'top'},{size:500},{opacity:110},{anything:1}])assert.throws(()=>subtitleStyle(s));
 const svg=subtitleSvg('متن فارسی',40,{color:'#FFE600',background:'#101C35',opacity:0,font:'regular'});assert.match(svg,/fill="#FFE600"/);assert.match(svg,/fill-opacity="1"/);assert.match(svg,/font-weight="400"/);assert.match(subtitleSvg('متن'),/fill-opacity="1"/);
});
test('cue edits retain every cue and reject overlap, markup, out-of-video times',()=>{
 const j={id,duration:12,transcript:{segments:[{start:0,end:3},{start:4,end:10}]},translation:{lines_fa:['اول','دوم']}};assert.equal(subtitleEditedContent(j).lines.length,2);assert.equal(subtitleEditedContent({...j,translation:{lines_fa:['متن\nفارسی','دوم']}}).lines[0],'متن فارسی');
 for(const e of [{lines:['<b>الف</b>','دوم'],segments:j.transcript.segments},{lines:['اول','دوم'],segments:[{start:0,end:5},{start:4,end:10}]},{lines:['اول','دوم'],segments:[{start:0,end:3},{start:4,end:13}]}])assert.throws(()=>subtitleEditedContent({...j,subtitle_edits:e}));assert.equal(subtitleStyledPath({...j,style_revision:3}),'subtitles/'+id+'/style-3.mp4');
});
test('assistant cannot open shared defaults; staff own settings callback remains under Telegram limit',async()=>{
 const sends=[];const db={from(){throw Error('must not inspect shared defaults')}};await handleSubtitleSettings({db,telegram:async(m,p)=>sends.push(p),answerCallback:async()=>{},update:{callback_query:{data:'ig:ss:open:g',id:'1'}},actor:'123',chat:{id:123,type:'private'},ownerIds:['999']});assert.match(sends[0].text,/فقط در دسترس مدیر/);assert.equal(await handleSubtitleSettings({db,update:{},actor:'123',chat:{id:-1,type:'group'},ownerIds:[]}),false);
 assert.ok(Buffer.byteLength('ig:ss:preview:'+id+':10000')<=64);
});
test('database enforces actor isolation, CAS, current source, stale-preview veto and RLS',async()=>{
 const db=new PGlite();try{
 const fixture=readFileSync(new URL('./video-persian-db.mjs',import.meta.url),'utf8');const ddl=fixture.slice(fixture.indexOf('create role anon;'),fixture.indexOf('`);'));
 await db.exec(ddl);await db.exec(readFileSync(new URL('../supabase/video-persian.sql',import.meta.url),'utf8'));await db.exec(readFileSync(new URL('../supabase/subtitle-settings.sql',import.meta.url),'utf8'));await db.exec("create function public.video_persian_source_matches(public.video_persian_jobs,public.news_items) returns boolean language sql as 'select true'");await db.exec(readFileSync(new URL('../supabase/subtitle-solid-background.sql',import.meta.url),'utf8'));
 await db.query('insert into telegram_assistants values(123,true)');await db.query('insert into news_items(id,telegram_chat_id,instagram_media) values($1,123,$2)',[id,JSON.stringify([{type:'video',file_id:'original'}])]);
 const job=(await db.query("insert into video_persian_jobs(item_id,actor_id,source_revision,media_index,source_file_id,source_path) values($1,123,1,0,'original','ig/123/source.mp4') returning *",[id])).rows[0];assert.deepEqual(subtitleStyle(job.subtitle_style),SUBTITLE_STYLE_DEFAULT);
 const set=async({actor=123,jobId=job.id,rev=0,style={...SUBTITLE_STYLE_DEFAULT,color:'#FFE600'},preview=false,owner=false}={})=>(await db.query('select set_subtitle_draft($1,$2,$3,$4,$5,$6,$7) r',[actor,jobId,rev,JSON.stringify(style),'{}',preview,owner])).rows[0].r;
 assert.equal((await set({jobId:null})).error,'owner_only');assert.equal((await set({actor:999})).error,'access_denied');assert.equal((await set()).ok,true);assert.equal((await set()).error,'stale_or_locked');
 await db.query("update video_persian_jobs set state='review',output_file_id='preview',translation=$2,transcript=$3,duration=12 where id=$1",[job.id,JSON.stringify({headline_fa:'عنوان فارسی ویدیو',caption_fa:'این کپشن فارسی ویدیوی آزمایشی است',lines_fa:['متن']}),JSON.stringify({segments:[{start:0,end:10}]})]);
 await assert.rejects(db.query('select apply_video_persian(123,$1,false)',[job.id]),/subtitle_preview_required/);assert.equal((await db.query('select instagram_media from news_items')).rows[0].instagram_media[0].file_id,'original');
 await db.exec("update news_items set publication_state='unknown'");assert.equal((await set({rev:1,preview:true})).error,'item_locked');await db.exec("update news_items set publication_state='idle'");
 assert.equal((await set({rev:1,preview:true})).ok,true);assert.equal((await db.query('select claim_video_persian() r')).rows[0].r.state,'rendering');assert.equal((await set({rev:1})).error,'stale_or_locked');
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);for(const table of ['subtitle_style_defaults','subtitle_edit_prompts','subtitle_preview_requests'])await assert.rejects(db.query('select * from '+table));await assert.rejects(db.query('select set_subtitle_draft(123,null,0,$1,$2,false,true)',[JSON.stringify(SUBTITLE_STYLE_DEFAULT),'{}']));await db.exec('reset role');}
 }finally{await db.close();}
});
import {processVideoPersian} from '../supabase/functions/_shared/video-persian-worker.mjs';
test('style preview renders saved edited cues with no AI call or budget reservation',async()=>{
 const writes=[],uploads=[];const job={id,actor_id:123,item_id:'item',state:'rendering',source_path:'ig/123/source.mp4',style_revision:2,duration:12,subtitle_style:{...SUBTITLE_STYLE_DEFAULT,color:'#FFE600'},transcript:{segments:[{start:0,end:10}]},translation:{lines_fa:['متن اصلی']},subtitle_edits:{segments:[{start:1,end:9}],lines:['متن اصلاح‌شده']}};
 const db={rpc(){throw Error('must not reserve AI budget')},from:()=>({update(v){writes.push(v);return this},eq(){return this},select(){return this},maybeSingle:async()=>({data:{id}}),then(fn){fn({})}}),storage:{from:()=>({download:async path=>path===job.source_path?{data:new Blob([new Uint8Array(20)])}:{data:null},upload:async(path,bytes)=>{uploads.push(path);return {}}})}};
 await processVideoPersian({db,job,telegram:()=>{throw Error('must not deliver while rendering')},fetcher:()=>{throw Error('no AI fetch')},render:async(bytes,srt,jobId,options)=>{assert.match(srt,/متن اصلاح‌شده/);assert.match(srt,/00:00:01,000 --> 00:00:09,000/);assert.equal(options.style.color,'#FFE600');assert.equal(options.revision,2);return bytes;}});
 assert.equal(writes.at(-1).state,'rendered');assert.equal(writes.at(-1).rendered_style_revision,2);assert.equal(uploads[0],'subtitles/'+id+'/style-2.mp4');
});
