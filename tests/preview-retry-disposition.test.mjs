import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('preview completion retries only recoverable work and reports the committed disposition', async () => {
 const db=new PGlite();
 try {
  await db.exec(`
   create role anon; create role authenticated; create role service_role;
   create table public.ai_budget_policy(id boolean primary key,max_retries integer not null);
   insert into public.ai_budget_policy values(true,1);
   create table public.radin_preview_jobs(item_id uuid primary key,state text,requested_at timestamptz,locked_at timestamptz,lease_token uuid,attempts integer,available_at timestamptz,last_error text,updated_at timestamptz);
   grant select on public.ai_budget_policy to service_role;
   grant select,update on public.radin_preview_jobs to service_role;
  `);
  const sql=readFileSync(new URL('../supabase/migrations/20261207063000_preview_retry_disposition.sql',import.meta.url),'utf8');
  await db.exec(sql);
  const item='01000000-0000-0000-0000-000000000001', lease='02000000-0000-0000-0000-000000000002';
  const finish=(reason,token=lease)=>db.query('select public.finish_radin_preview_v2($1,$2,$3) as state',[item,token,reason]).then(x=>x.rows[0].state);
  const run=async(reason,attempt,want,fresh=false)=>{
   await db.exec('reset role; truncate public.radin_preview_jobs');
   await db.query("insert into public.radin_preview_jobs(item_id,state,lease_token,attempts,requested_at,locked_at) values ($1,'processing',$2,$3,now()+make_interval(secs=>$4),now())",[item,lease,attempt,fresh?3:-3]);
   await db.exec('set role service_role');
   assert.equal(await finish(reason,item),null);
   assert.equal(await finish(reason),want);
   const {rows:[row]}=await db.query('select state, attempts, lease_token from public.radin_preview_jobs');
   assert.deepEqual(row,{state:want,attempts:fresh?0:attempt,lease_token:null});
  };
  await run('economic_source_image_required',1,'failed');
  await run('poster_choice_required',1,'failed');
  await run('ai_budget_minimum_balance',1,'failed');
  await run('economic_gemini_busy',1,'queued');
  await run('economic_gemini_busy',2,'failed');
  await run('economic_source_image_required',2,'queued',true);
  await run(null,1,'complete');
  await db.exec('reset role; set role anon');
  await assert.rejects(finish(null),/permission denied/);
 } finally { await db.close(); }
});
