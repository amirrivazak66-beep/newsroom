import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('manual-only cleanup archives eligible staff drafts; keeps manual schedules, receipts, and running work',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create table bot_settings(id text primary key, auto_publish boolean,schedule_interval_minutes int,queue_limit int,channel_username text,updated_at timestamptz);
   insert into bot_settings values('main',true,5,5,'@RadinNews',now());
   create table news_items(id uuid primary key default gen_random_uuid(),title text,telegram_chat_id bigint,published boolean default false, telegram_message_id bigint,publication_state text default 'idle',review_status text default 'pending',scheduled_at timestamptz,manual_schedule boolean default false,editorial_revision int default 1,expires_at timestamptz,updated_at timestamptz,trace_id uuid default gen_random_uuid(),approved_revision int,approved_at timestamptz,approved_by text);
   create table telegram_assistants(telegram_user_id bigint, active boolean);insert into telegram_assistants values(1001,true),(1002,false);
   create table radin_preview_jobs(item_id uuid,state text,last_error text,locked_at timestamptz,lease_token uuid,updated_at timestamptz);
   create table bot_activity(event_type text,item_id uuid,actor text,details jsonb,created_at timestamptz default now());
   create table publication_attempts(id uuid primary key default gen_random_uuid(),item_id uuid,revision int,trace_id uuid,destination text,actor text,state text,attempt_no int);
   create function seal_editorial_version(uuid) returns jsonb language sql as 'select jsonb_build_object(''seal_ok'',true)';
   create function editorial_policy_allows(uuid) returns boolean language sql as 'select true';
   insert into news_items(title,telegram_chat_id,publication_state,scheduled_at,manual_schedule,published) values
    ('manager',2001,'idle',null,false,false),('assistant',1001,'idle',now()-interval '2m',false,false),
    ('manual',1001,'idle',now()-interval '3m',true,false),('uncertain',1001,'unknown',now(),false,false),
    ('claimed',1001,'claimed',null,false,false),('running',1001,'idle',null,false,false),
    ('published',1001,'sent',null,false,true),('irrelevant',1002,'idle',null,false,false);
   insert into radin_preview_jobs(item_id,state) select id,case when title='running' then 'processing' else 'queued' end from news_items where title in ('manager','manual','running');
  `);
  await db.exec(read('supabase/migrations/20261207064000_manual_only_newsroom_queue.sql'));
  await db.exec("select set_config('radin.cleanup.manager_ids','2001',false)");
  const cleanup=read('docs/manual-only-queue-cleanup-2026-12-07.sql');
  const results=await db.exec(cleanup);
  assert.deepEqual(results.at(-1).rows,[{removed_manager:1,removed_assistant:1,cancelled_preview_jobs:1,audit_rows:2}]);
  assert.deepEqual((await db.exec(cleanup)).at(-1).rows,[{removed_manager:0,removed_assistant:0,cancelled_preview_jobs:0,audit_rows:0}]);
  const {rows:[settings]}=await db.query('select auto_publish,manual_queue_only from bot_settings');
  assert.deepEqual(settings,{auto_publish:true,manual_queue_only:true});
  assert.equal((await db.query('select fill_radin_publish_queue(array[1001]::bigint[]) as count')).rows[0].count,0);
  assert.equal((await db.query("select state from radin_preview_jobs join news_items on item_id=id where title='manual'")).rows[0].state,'queued');
  assert.equal((await db.query("select state from radin_preview_jobs join news_items on item_id=id where title='running'")).rows[0].state,'processing');
  assert.deepEqual((await db.query("select title from news_items where publication_state='blocked' order by title")).rows.map(x=>x.title),['assistant','manager']);
  assert.equal((await db.query("select (claim_editorial_publication_v2(id,'old',false,1,true))->>'error' as error from news_items where title='assistant'")).rows[0].error,'removed_from_queue');
  assert.equal((await db.query("select claim_editorial_publication_v2(id,'cron',true,1) as result from news_items where title='manual'")).rows[0].result.seal_ok,true);
 } finally {await db.close();}
});
