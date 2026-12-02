import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create table ai_usage_events(id uuid default gen_random_uuid(),item_id uuid,provider text,model text,task text,status text,cost_known boolean,estimated_cost_usd numeric,created_at timestamptz default now());`);
await db.exec(readFileSync(new URL('../supabase/hardening/ai-budget.sql',import.meta.url),'utf8'));
const item='c8a5effe-74a7-4354-8084-1f323bd9cfaf';
const reserve=async()=> (await db.query("select reserve_ai_operation($1,'text') as result",[item])).rows[0].result;
assert.equal((await reserve()).allowed,true);
await db.exec('update ai_daily_budgets set request_limit=3');
await db.query("insert into ai_usage_events(item_id,provider,model,task,status,estimated_cost_usd) values($1,'openai','model','headline','succeeded',1)",[item]);
assert.equal((await reserve()).remaining,1,'success receipt must not double-count its reservation');
assert.equal((await reserve()).remaining,0,'in-flight reservations count even without success');
assert.equal((await reserve()).allowed,false,'request limit remains enforced');
await db.exec('truncate ai_usage_events;update ai_daily_budgets set request_limit=300');
await db.query("insert into ai_usage_events(item_id,provider,model,task,status,estimated_cost_usd) values($1,'openai','legacy','headline','succeeded',10)",[item]);
assert.equal((await reserve()).allowed,false,'dollar cap remains enforced');
await db.exec('update ai_usage_events set estimated_cost_usd=0;update ai_daily_budgets set request_limit=1');
assert.equal((await reserve()).allowed,false,'legacy results without reservations still count');
await db.exec('truncate ai_usage_events;update ai_daily_budgets set request_limit=1');
const results=await Promise.all([reserve(),reserve()]);
assert.equal(results.filter(r=>r.allowed).length,1,'only one request can take the final slot');
for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);await assert.rejects(reserve());await db.exec('reset role');
}
await db.close();console.log('PASS: reservation/result deduplication, pending calls, legacy usage, request/dollar caps, last-slot claim, public-role denial');
