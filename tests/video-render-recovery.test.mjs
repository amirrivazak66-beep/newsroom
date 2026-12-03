import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {PGlite} from '@electric-sql/pglite';
test('bounded render recovery preserves checkpoints, never retries AI/delivery or changed/published sources',async()=>{
 const db=new PGlite(),id='10000000-0000-4000-8000-000000000001';try{
 const fixture=readFileSync(new URL('./video-persian-db.mjs',import.meta.url),'utf8');await db.exec(fixture.slice(fixture.indexOf('create role anon;'),fixture.indexOf('`);')));await db.exec('alter table news_items add column video_file_id text;');
 for(const f of ['video-persian.sql','subtitle-settings.sql','video-persian-180-seconds.sql','video-persian-render-checkpoints.sql','video-persian-telegram.sql'])await db.exec(readFileSync(new URL('../supabase/'+f,import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../supabase/video-render-recovery.sql',import.meta.url),'utf8').split("select cron.schedule")[0]);
 await db.query("insert into news_items(id,telegram_chat_id,video_file_id) values($1,123,'original')",[id]);const job=(await db.query('select enqueue_video_persian(123,$1,0,true) r',[id])).rows[0].r;
 const reset=async(state='rendering')=>db.query("update video_persian_jobs set state=$2,transcript='{}',translation='{}',render_progress='{\"next\":12,\"revision\":2}',updated_at=now()-interval '6 minutes' where id=$1",[job.id,state]);
 const recover=async()=>(await db.query('select recover_stale_video_renders() n')).rows[0].n;
 await reset();assert.equal(await recover(),1);let j=(await db.query('select * from video_persian_jobs')).rows[0];assert.equal(j.state,'translated');assert.deepEqual(j.render_progress,{next:12,revision:2,recoveries:1});
 await db.exec("update video_persian_jobs set state='rendering',updated_at=now()-interval '6 minutes'");assert.equal(await recover(),1);await db.exec("update video_persian_jobs set state='rendering',updated_at=now()-interval '6 minutes'");assert.equal(await recover(),0);
 for(const state of ['transcribing','translating','delivering','unknown']){await reset(state);assert.equal(await recover(),0);}
 await reset();await db.exec('update news_items set published=true');assert.equal(await recover(),0);await db.exec('update news_items set published=false,editorial_revision=2');assert.equal(await recover(),0);
 await db.exec('set role anon');await assert.rejects(db.query('select recover_stale_video_renders()'));await db.exec('reset role');
 }finally{await db.close();}
});
