import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create table telegram_trial_accounts(telegram_user_id bigint primary key);insert into telegram_trial_accounts values(200),(201);create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
await db.exec(readFileSync(new URL('../supabase/trial-branding.sql',import.meta.url),'utf8'));
assert.equal((await db.query("select public from storage.buckets where id='telegram-brand-assets'")).rows[0].public,false);
await db.exec('set role service_role');
await db.query("insert into telegram_brand_profiles(telegram_user_id,chat_id,step,logo_path,primary_color,channel_tag) values(200,200,'ready','telegram/200/logo.png','#007F68','@ExampleNews')");
await assert.rejects(db.query("insert into telegram_brand_profiles(telegram_user_id,chat_id) values(201,200)"));
await assert.rejects(db.query("insert into telegram_brand_profiles(telegram_user_id,chat_id,step) values(201,201,'ready')"));
await assert.rejects(db.query("update telegram_brand_profiles set primary_color='url(https://evil)' where telegram_user_id=200"));
await assert.rejects(db.query("update telegram_brand_profiles set channel_tag='@bad<script>' where telegram_user_id=200"));
for(const role of ['anon','authenticated']){await db.exec('reset role;set role '+role);await assert.rejects(db.query('select * from telegram_brand_profiles'));await assert.rejects(db.query("update telegram_brand_profiles set channel_tag='@Attacker'"));}
await db.close();console.log('PASS: private brand asset bucket, chat/account identity, complete profile requirements, color/tag constraints and public API denial');
