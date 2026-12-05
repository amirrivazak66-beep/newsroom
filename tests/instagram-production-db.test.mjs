import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {PGlite} from '@electric-sql/pglite';
test('three Instagram production routes enforce actor ownership, explicit cost consent, source revisions and queue separation',async()=>{
 const db=new PGlite(),id='10000000-0000-4000-8000-000000000001',importId='20000000-0000-4000-8000-000000000001';try{
  const fixture=readFileSync(new URL('./hardening-db.mjs',import.meta.url),'utf8').match(/await db.exec\(`([\s\S]*?)`\);/)[1];await db.exec(fixture);
  await db.exec(`alter table news_items add column instagram_import_id uuid,add column instagram_mode text,add column instagram_media jsonb,add column instagram_selected_index integer,add column telegram_generate_graphic boolean,add column poster_style text,add column telegram_subtitle_job_id uuid,add column image_url text;
   create table telegram_assistants(telegram_user_id bigint,active boolean);insert into telegram_assistants values(123,true),(456,true);
   create table instagram_import_jobs(id uuid,actor_id bigint,item_id uuid,state text,media jsonb,post jsonb);
   create table ai_cost_settings(id boolean,fx_toman numeric);insert into ai_cost_settings values(true,303000);
   create table ai_cost_rates(task text primary key,label text,unit_usd numeric);`);
  await db.exec(readFileSync(new URL('../supabase/instagram-production.sql',import.meta.url),'utf8'));
  const media=[{index:0,type:'photo',file_id:'telegram_photo_original',storage_path:'ig/123/'+importId+'/0.jpg'},{index:1,type:'video',file_id:'telegram_video_original',thumbnail_path:'ig/123/'+importId+'/1-thumb.jpg'}];
  await db.query("insert into news_items(id,title,summary,original_summary,image_url,original_image_url,source_type,telegram_chat_id,instagram_import_id,instagram_mode,instagram_media) values($1,'تیتر مسکن','متن خبر کامل درباره مسکن','متن خبر کامل درباره مسکن','https://source/image','https://source/image','instagram',123,$2,'original',$3)",[id,importId,media]);
  await db.query("insert into instagram_import_jobs values($1,123,$2,'complete',$3,'{}')",[importId,id,media]);
  const action=async(actor,act,which=id,count=1)=>(await db.query('select instagram_production_action($1,$2,$3,$4) r',[actor,act,which,count])).rows[0].r;
  assert.equal((await action(999,'direct')).error,'access_denied');assert.equal((await action(456,'direct')).error,'story_locked');
  assert.equal((await action(123,'direct')).choice,'direct');let n=(await db.query('select * from news_items')).rows[0];assert.deepEqual(n.instagram_media,media);assert.equal(n.telegram_generate_graphic,false);assert.equal(n.poster_style,'economic');assert.equal(n.scheduled_at,null);assert.equal(n.review_status,'pending');
  assert.equal((await action(123,'watermark')).choice,'watermark');
  let q=(await action(123,'quote',id,2)).job;assert.equal(q.state,'quoted');assert.equal(Number(q.cap_usd),.026);assert.equal(q.output_count,2);assert.equal((await action(123,'quote',id,2)).job.id,q.id);
  assert.equal((await action(456,'read',q.id)).error,'job_unavailable');assert.equal((await action(123,'render',q.id)).reused,true);assert.equal((await action(123,'read',q.id)).execute,'read');assert.equal((await action(123,'read',q.id)).reused,true);
  await db.query("update instagram_poster_jobs set state='review',copy=$2 where id=$1",[q.id,{posters:[{headline:'تیتر جدید'}],caption:'کپشن جدید و کامل'}]);assert.equal((await action(123,'render',q.id)).execute,'render');assert.equal((await action(123,'render',q.id)).reused,true);
  const outputs=[0,1].map(index=>({index,type:'photo',file_id:'telegram_generated_'+index,url:'https://test.supabase.co/storage/v1/object/public/radin-graphics/instagram-posters/'+id+'/'+q.id+'/'+index+'.png'}));
  await db.query("update instagram_poster_jobs set state='ready',outputs=$2 where id=$1",[q.id,outputs]);assert.equal((await action(123,'apply',q.id)).publication,false);n=(await db.query('select * from news_items')).rows[0];assert.deepEqual(n.instagram_media,outputs);assert.equal(n.instagram_processing_choice,'poster');assert.equal(n.review_status,'pending');assert.equal(n.scheduled_at,null);assert.equal(n.published,false);assert.equal((await action(123,'apply',q.id)).reused,true);
  // Changed source invalidates every old quote; unknown work cannot be silently retried.
  q=(await action(123,'quote')).job;await db.query('update news_items set editorial_revision=editorial_revision+1 where id=$1',[id]);assert.equal((await action(123,'read',q.id)).error,'source_changed');
  q=(await action(123,'quote')).job;await db.query("update instagram_poster_jobs set state='unknown' where id=$1",[q.id]);assert.equal((await action(123,'read',q.id)).reused,true);
  await db.query("update instagram_poster_jobs set state='rendering',render_phase='rasterizing',copy='{}',updated_at=now()-interval '6 minutes' where id=$1",[q.id]);let interrupted=(await action(123,'status',q.id)).job;assert.equal(interrupted.state,'failed');assert.equal(interrupted.error_code,'poster_render_interrupted_safe_resume');assert.equal((await action(123,'render',q.id)).execute,'render');
  await db.query("update instagram_poster_jobs set render_phase='sending',updated_at=now()-interval '6 minutes' where id=$1",[q.id]);interrupted=(await action(123,'status',q.id)).job;assert.equal(interrupted.state,'unknown');assert.equal((await action(123,'render',q.id)).reused,true);
  await db.query("update news_items set publication_state='unknown' where id=$1",[id]);assert.equal((await action(123,'direct')).error,'story_locked');
  await db.exec('set role anon');await assert.rejects(db.query('select * from instagram_poster_jobs'));await assert.rejects(action(123,'quote'));await db.exec('reset role');
 }finally{await db.close();}
});
