import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create table news_items(id uuid primary key,published boolean default false,review_status text default 'pending',telegram_chat_id bigint,poster_style text default 'economic' constraint news_items_poster_style_check check(poster_style in('economic','creative')),telegram_generate_graphic boolean,pending_graphic_prompt text,updated_at timestamptz);
create table radin_preview_jobs(item_id uuid primary key,chat_id bigint,state text default 'queued',attempts int default 0,requested_at timestamptz default now(),available_at timestamptz default now(),last_error text,updated_at timestamptz default now(),locked_at timestamptz,lease_token uuid);
create table bot_activity(item_id uuid,event_type text,actor text,details jsonb);
create table ai_budget_policy(id boolean,max_retries int);insert into ai_budget_policy values(true,1);
grant all on news_items,radin_preview_jobs,bot_activity,ai_budget_policy to service_role;`);
await db.exec(readFileSync(new URL('../supabase/poster-choice.sql',import.meta.url),'utf8'));
const id='c8a5effe-74a7-4354-8084-1f323bd9cfaf';await db.query("insert into news_items(id,telegram_chat_id,poster_style,poster_choice_token) values($1,123,'pending','abcdef123456')",[id]);await db.exec('set role service_role');
const choose=async(actor=123,token='abcdef123456',style='economic')=>(await db.query('select choose_radin_poster($1,$2,$3,$4) r',[id,actor,token,style])).rows[0].r;
assert.equal((await db.query('select enqueue_radin_preview($1,123) r',[id])).rows[0].r,false,'pending stories cannot enter rendering queue');
assert.equal((await choose(999)).selected,false);assert.equal((await choose(123,'000000000000')).selected,false);
const both=await Promise.all([choose(),choose(123,'abcdef123456','creative')]);assert.equal(both.filter(x=>x.selected).length,1);assert.equal((await db.query('select count(*) n from radin_preview_jobs')).rows[0].n,1);assert.equal((await db.query('select count(*) n from bot_activity')).rows[0].n,1);
await db.exec("update news_items set poster_style='pending',poster_choice_token='112233445566';update radin_preview_jobs set state='queued'");assert.equal((await choose()).selected,false,'old forwarded-message card cannot choose for replacement content');assert.equal((await db.query('select count(*) n from claim_radin_preview()')).rows[0].n,0,'scheduled rendering skips unchosen material');
assert.equal((await choose(123,'112233445566','creative')).selected,true);
for(const role of ['anon','authenticated']){await db.exec('reset role;set role '+role);await assert.rejects(choose());}
await db.close();console.log('PASS: mandatory choice, actor/token binding, first-choice wins, atomic queueing, stale-card denial, scheduler gate and role denial');
