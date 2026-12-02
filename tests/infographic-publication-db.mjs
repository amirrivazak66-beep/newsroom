import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite();await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create table news_items(id uuid primary key);');await db.exec(readFileSync(new URL('../supabase/infographic-publication.sql',import.meta.url),'utf8'));
const item='c8a5effe-74a7-4354-8084-1f323bd9cfaf',url='https://gtbrkufbsllbosdyogfx.supabase.co/storage/v1/object/public/radin-graphics/infographics/'+item+'-abc.jpg';await db.query('insert into news_items values($1)',[item]);await db.exec('set role service_role');
const register=()=>db.query('select register_infographic_publication($1,$2,$3,$4,$5) as p',[item,url,'caption','@RadinNews',100]);
const a=(await register()).rows[0].p,b=(await register()).rows[0].p;assert.equal(a.id,b.id);
const claim=()=>db.query('select * from claim_infographic_publication($1)',[a.id]);
const [first,second]=await Promise.all([claim(),claim()]);assert.equal(first.rows.length+second.rows.length,1);assert.ok((first.rows[0]||second.rows[0]).attempt_token);
await db.query("update telegram_infographic_publications set state='unknown' where id=$1",[a.id]);assert.equal((await claim()).rows.length,0);
await db.query("update telegram_infographic_publications set state='failed',last_error='blocked_source_policy' where id=$1",[a.id]);assert.equal((await claim()).rows.length,0);
await db.query("update telegram_infographic_publications set last_error=null where id=$1",[a.id]);assert.equal((await claim()).rows.length,1);
await db.query("update telegram_infographic_publications set state='sent',telegram_message_id=900 where id=$1",[a.id]);assert.equal((await claim()).rows.length,0);assert.equal((await register()).rows[0].p.state,'sent');
await assert.rejects(db.query('select register_infographic_publication($1,$2,$3,$4,$5)',[item,'https://evil.example/a.jpg','caption','@RadinNews',100]));
for(const role of ['anon','authenticated']){await db.exec('reset role;set role '+role);await assert.rejects(db.query('select * from telegram_infographic_publications'));await assert.rejects(claim());}
await db.close();console.log('PASS: unique snapshot, exclusive publication claim, unknown/sent duplicate denial, explicit failure retry, asset origin check and public-role denial');
