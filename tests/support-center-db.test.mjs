import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {PGlite} from '@electric-sql/pglite';
test('support tickets enforce ownership, source revisions, manager consent, idempotency and no publication repair',async()=>{
 const db=new PGlite(),id='10000000-0000-4000-8000-000000000001';try{
 const fixture=readFileSync(new URL('./video-persian-db.mjs',import.meta.url),'utf8');await db.exec(fixture.slice(fixture.indexOf('create role anon;'),fixture.indexOf('`);')));await db.exec('alter table news_items add column video_file_id text;');
 for(const f of ['video-persian.sql','subtitle-settings.sql','video-persian-180-seconds.sql','video-persian-render-checkpoints.sql','video-persian-telegram.sql'])await db.exec(readFileSync(new URL('../supabase/'+f,import.meta.url),'utf8'));
 await db.exec(`alter table instagram_import_jobs add column state text,add column error_code text,add column updated_at timestamptz,add column run_id text;
 create table radin_preview_jobs(item_id uuid,chat_id bigint,state text,last_error text,updated_at timestamptz,locked_at timestamptz);
 create table media_watermark_jobs(item_id uuid,state text,error_code text,updated_at timestamptz);
 create table publication_attempts(id uuid,item_id uuid,state text,error_code text,started_at timestamptz);
 create table telegram_infographic_publications(id uuid,item_id uuid,state text,last_error text,updated_at timestamptz);
 create table ai_usage_events(id uuid,item_id uuid,status text,task text,created_at timestamptz);
 create table bot_activity(id uuid,item_id uuid,event_type text,created_at timestamptz);`);
 await db.exec(readFileSync(new URL('../supabase/bot-support-center.sql',import.meta.url),'utf8'));
 await db.exec('alter table video_persian_jobs add column translation_attempts integer not null default 0');
 await db.exec(readFileSync(new URL('../supabase/video-translation-support-retry.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../supabase/instagram-recovery-report.sql',import.meta.url),'utf8'));
 await db.exec('insert into telegram_assistants values(123,true),(456,true)');await db.query("insert into news_items(id,telegram_chat_id,video_file_id) values($1,123,'original')",[id]);const j=(await db.query('select enqueue_video_persian(123,$1,0,false) r',[id])).rows[0].r;
 await db.query("update video_persian_jobs set state='unknown',error_code='worker_interrupted_no_automatic_retry',transcript='{}',translation='{}',render_progress='{\"next\":12,\"revision\":0}' where id=$1",[j.id]);
 const action=async(actor,owner,act,section=null,source=null,ticket=null)=>(await db.query('select bot_support_action($1,$2,$3,$4,$5,$6) r',[actor,owner,act,section,source,ticket])).rows[0].r;
 assert.equal((await action(456,false,'list')).rows.length,0);assert.equal((await action(456,false,'check','video',j.id)).error,'issue_unavailable');
 const assistant=await action(123,false,'check','video',j.id);assert.equal((await action(123,false,'recover',null,null,assistant.ticket)).error,'manager_required');
 let check=await action(999,true,'check','video',j.id);assert.equal(check.operation,'render');assert.equal((await action(999,true,'quote',null,null,check.ticket)).can_recover,true);assert.equal((await action(456,true,'recover',null,null,check.ticket)).error,'ticket_unavailable');
 await db.exec('update news_items set editorial_revision=2');assert.equal((await action(999,true,'recover',null,null,check.ticket)).error,'source_changed_recheck');await db.exec('update news_items set editorial_revision=1');check=await action(999,true,'check','video',j.id);
 assert.equal((await action(999,true,'recover',null,null,check.ticket)).state,'queued');assert.equal((await action(999,true,'recover',null,null,check.ticket)).already_processed,true);let row=(await db.query('select * from video_persian_jobs')).rows[0];assert.equal(row.state,'translated');assert.equal(row.render_progress.next,12);
 assert.equal((await action(999,true,'report',null,null,check.ticket)).current_state,'translated');
 await db.exec("update video_persian_jobs set state='unknown',error_code='worker_interrupted_no_automatic_retry',output_path='private.mp4'");const unknown=await action(999,true,'check','video',j.id);assert.equal(unknown.operation,'manual');assert.equal((await action(999,true,'recover',null,null,unknown.ticket)).error,'manual_review_required');
 const pub='20000000-0000-4000-8000-000000000001';await db.query("insert into publication_attempts values($1,$2,'unknown','send_uncertain',now())",[pub,id]);const p=await action(999,true,'check','publication',pub);assert.equal(p.operation,'manual');assert.equal((await action(999,true,'quote',null,null,p.ticket)).can_recover,false);
 const imp='30000000-0000-4000-8000-000000000001';await db.query("insert into instagram_import_jobs(id,actor_id,state,error_code,updated_at,run_id) values($1,123,'unknown','receipt_uncertain',now(),'ExistingRun12345')",[imp]);const ig=await action(999,true,'check','instagram',imp);assert.equal(ig.operation,'poll');assert.equal((await action(999,true,'recover',null,null,ig.ticket)).state,'queued');assert.equal((await db.query('select run_id from instagram_import_jobs where id=$1',[imp])).rows[0].run_id,'ExistingRun12345');
 await db.query("update instagram_import_jobs set state='failed',error_code='instagram_media_download_failed' where id=$1",[imp]);const report=await action(999,true,'report',null,null,ig.ticket);assert.equal(report.state,'failed');assert.equal(report.result_code,'recovery_failed');assert.equal(report.error_code,'instagram_media_download_failed');assert.equal(report.source_id,imp);
 await db.query("update instagram_import_jobs set state='complete',item_id=$2,error_code=null where id=$1",[imp,id]);assert.equal((await action(999,true,'report',null,null,ig.ticket)).state,'complete');await db.query('update instagram_import_jobs set item_id=null where id=$1',[imp]);
 await db.query("update instagram_import_jobs set state='unknown',run_id=null,updated_at=now() where id=$1",[imp]);assert.equal((await action(999,true,'check','instagram',imp)).operation,'manual');
 await db.exec("update video_persian_jobs set state='unknown',error_code='video_translation_invalid',translation=null,output_path=null,output_file_id=null,translation_attempts=0,updated_at=now()");
 const paid=await action(999,true,'check','video',j.id);assert.equal(paid.operation,'translate');const quote=await action(999,true,'quote',null,null,paid.ticket);assert.equal(quote.ai_usd,.011);assert.equal(quote.can_recover,true);assert.equal((await action(123,false,'recover',null,null,paid.ticket)).error,'ticket_unavailable');
 assert.equal((await action(999,true,'recover',null,null,paid.ticket)).state,'queued');assert.equal((await action(999,true,'recover',null,null,paid.ticket)).already_processed,true);row=(await db.query('select * from video_persian_jobs')).rows[0];assert.equal(row.state,'transcribed');assert.equal(row.translation_attempts,1);assert.deepEqual(row.transcript,{});
 await db.exec("update video_persian_jobs set state='failed',error_code='video_translation_invalid',updated_at=now()");assert.equal((await action(999,true,'check','video',j.id)).operation,'manual');
 await db.exec("update video_persian_jobs set translation_attempts=0,error_code='worker_interrupted_no_automatic_retry',updated_at=now()");assert.equal((await action(999,true,'check','video',j.id)).operation,'manual');
 await db.exec('set role anon');await assert.rejects(db.query('select bot_support_action(999,true,\'list\')'));await assert.rejects(db.query('select * from bot_support_repairs'));await db.exec('reset role');
 }finally{await db.close();}
});
