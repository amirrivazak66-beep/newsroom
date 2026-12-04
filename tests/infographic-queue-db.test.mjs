import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {PGlite} from '@electric-sql/pglite';
test('standalone infographic queue needs explicit consent, binds actor/source/channel, deduplicates and claims once',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table telegram_assistants(telegram_user_id bigint,active boolean);insert into telegram_assistants values(123,true),(456,true);
 create table news_items(id uuid primary key default gen_random_uuid(),title text not null,original_title text,original_summary text,summary text,rewritten_text text,telegram_chat_id bigint,source_type text,source_name text,source_url text not null,original_image_url text,image_url text,published boolean default false,review_status text default 'pending',poster_style text,editorial_revision integer default 1,scheduled_at timestamptz);
 create table ai_cost_rates(task text primary key,label text,unit_usd numeric);
 create table bot_settings(id text primary key,channel_username text,auto_publish boolean,schedule_interval_minutes integer,queue_limit integer);insert into bot_settings values('main','@RadinNews',true,5,20);
 create table bot_activity(item_id uuid,event_type text,actor text,details jsonb);
 `);
 await db.exec(readFileSync(new URL('../supabase/infographic-studio.sql',import.meta.url),'utf8'));await db.exec(readFileSync(new URL('../supabase/infographic-queue.sql',import.meta.url),'utf8'));
 const action=async(actor,owner,act,id=null)=>(await db.query('select infographic_queue_action($1,$2,$3,$4) r',[actor,owner,act,id])).rows[0].r;
 const album=(await db.query("select collect_infographic_slide(123,false,'one',1,'file','photo','متن خبر برای طراحی') r")).rows[0].r;await db.exec("update infographic_albums set updated_at=now()-interval '10 seconds'");const job=(await db.query("select infographic_studio_action(123,false,'open',$1,'album') r",[album.id])).rows[0].r.job;
 const image='https://test.supabase.co/storage/v1/object/public/radin-graphics/infographics/'+job.item_id+'-'+'a'.repeat(32)+'.jpg';
 await db.query("update infographic_studio_jobs set state='ready',extraction=$2,output_url=$3,output_caption='کپشن کامل و محتوای آماده برای انتشار' where id=$1",[job.id,{title:'اینفوگرافیک آزمایشی',approved:true},image]);
 assert.equal((await action(456,false,'quote',job.id)).error,'infographic_not_ready');
 const q=(await action(123,false,'quote',job.id)).queue;assert.equal(q.state,'draft');assert.equal((await db.query('select count(*) n from claim_infographic_queue(3)')).rows[0].n,0,'draft is never sent');assert.equal((await action(456,false,'confirm',q.id)).error,'queue_item_unavailable');
 const first=await action(123,false,'confirm',q.id);assert.equal(first.queue.state,'queued');assert.ok(Date.parse(first.queue.scheduled_at)>Date.now());assert.equal((await action(123,false,'confirm',q.id)).reused,true);assert.equal((await db.query('select count(*) n from infographic_publish_queue')).rows[0].n,1);
 assert.equal((await action(456,false,'list')).rows.length,0);assert.equal((await action(999,true,'list')).rows.length,1);
 await db.exec("update infographic_publish_queue set scheduled_at=now()-interval '1 minute';update bot_settings set auto_publish=false");assert.equal((await db.query('select count(*) n from claim_infographic_queue(3)')).rows[0].n,0);
 await db.exec('update bot_settings set auto_publish=true');const claimed=(await db.query('select * from claim_infographic_queue(3)')).rows;assert.equal(claimed.length,1);assert.equal(claimed[0].state,'sending');assert.equal((await db.query('select count(*) n from claim_infographic_queue(3)')).rows[0].n,0,'cannot claim sending record again');assert.equal((await action(123,false,'cancel',q.id)).error,'publication_locked');
 await db.exec("update infographic_publish_queue set updated_at=now()-interval '6 minutes'");await db.query('select * from claim_infographic_queue(3)');assert.equal((await db.query('select state from infographic_publish_queue')).rows[0].state,'unknown');assert.equal((await db.query('select count(*) n from claim_infographic_queue(3)')).rows[0].n,0,'unknown never retried');
 // A new edited asset cannot be approved using an older draft.
 await db.query("update infographic_studio_jobs set output_url=replace(output_url,$2,$3),updated_at=clock_timestamp() where id=$1",[job.id,'a'.repeat(32),'b'.repeat(32)]);assert.equal((await action(123,false,'quote',job.id)).locked,true,'new artwork cannot bypass a prior unknown send');await db.exec("update infographic_publish_queue set state='sent',photo_message_id=123 where state='unknown'");const stale=(await action(123,false,'quote',job.id)).queue;await db.query("update infographic_studio_jobs set updated_at=clock_timestamp() where id=$1",[job.id]);assert.equal((await action(123,false,'confirm',stale.id)).error,'source_changed');
 // Changed channel and expired drafts require a new confirmation.
 const fresh=(await action(123,false,'quote',job.id)).queue;await db.exec("update bot_settings set channel_username='@OtherNews'");assert.equal((await action(123,false,'confirm',fresh.id)).error,'channel_changed');await db.exec("update bot_settings set channel_username='@RadinNews';update infographic_publish_queue set expires_at=now()-interval '1 minute' where state='draft'");assert.equal((await action(123,false,'confirm',fresh.id)).error,'publication_quote_expired');
 const cancel=(await action(123,false,'quote',job.id)).queue;assert.equal((await action(123,false,'cancel',cancel.id)).queue.state,'cancelled');
 await db.query("update news_items set review_status='rejected' where id=$1",[job.item_id]);assert.equal((await action(123,false,'quote',job.id)).error,'story_rejected');
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.query("select infographic_queue_action(123,true,'list')"));await assert.rejects(db.query('select * from infographic_publish_queue'));await db.exec('reset role');}
 }finally{await db.close();}
});
