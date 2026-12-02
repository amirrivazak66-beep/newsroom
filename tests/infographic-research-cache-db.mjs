import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite();await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create table news_items(id uuid primary key);');
await db.exec(readFileSync(new URL('../supabase/infographic-research-cache.sql',import.meta.url),'utf8'));
const a='0c46e4a1-995b-432e-8829-6f711f921998',b='f17d9f92-dd24-4039-8978-9afabcbdb978';await db.query('insert into news_items values($1),($2)',[a,b]);await db.exec('set role service_role');
const fingerprint='a'.repeat(32),research={points:[{text:'نکته مستند'}],sources:[{url:'https://example.org'}]};
for(const id of [a,b])await db.query('insert into infographic_research_cache(item_id,fingerprint,research) values($1,$2,$3)',[id,fingerprint,research]);
assert.equal((await db.query('select count(*)::int as n from infographic_research_cache')).rows[0].n,2);
await assert.rejects(db.query('insert into infographic_research_cache(item_id,fingerprint,research) values($1,$2,$3)',[a,'b'.repeat(32),{}]));
await assert.rejects(db.query('insert into infographic_research_cache(item_id,fingerprint,research) values($1,$2,$3)',[a,'bad',research]));
for(const role of ['anon','authenticated']){await db.exec('reset role;set role '+role);await assert.rejects(db.query('select * from infographic_research_cache'));await assert.rejects(db.query('delete from infographic_research_cache'));}
await db.close();console.log('PASS: private JSON research cache, independent item namespaces, schema validation and anonymous/authenticated denial');
