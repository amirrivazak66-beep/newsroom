import test from 'node:test';
import assert from 'node:assert/strict';
import {assistantId,activeAssistantIds,assistantCallbackAllowed,handleAssistantFlow} from '../supabase/functions/_shared/assistant-access.mjs';
const fixture=()=>{
 const rows=new Map(),writes=[],sent=[];
 const db={from(name){assert.equal(name,'telegram_assistants');let filter=null;
 const q={select(){return q},eq(key,value){filter=[key,value];return q},order(){return q},limit(){return q},then(resolve){return Promise.resolve({data:[...rows.values()].filter(x=>!filter||x[filter[0]]===filter[1]),error:null}).then(resolve)},
 upsert(row){writes.push(row);rows.set(String(row.telegram_user_id),row);return Promise.resolve({error:null})},
 update(row){return {eq(key,id){writes.push(row);if(rows.has(String(id)))rows.set(String(id),{...rows.get(String(id)),...row});return Promise.resolve({error:null})}}}};return q;}};
 const run=async(update)=>handleAssistantFlow({db,telegram:async(method,body)=>{sent.push(body);return {response:{ok:true},result:{ok:true}}},answerCallback:async()=>{},update,ownerIds:['100']});
 return {run,rows,writes,sent,db};
};
const msg=(text,id=100,type='private')=>({message:{text,from:{id},chat:{id,type}}});
const cb=(data,id=100,type='private')=>({callback_query:{id:'cb1',data,from:{id},message:{chat:{id,type}}}});
test('IDs normalize Persian digits, reject usernames, unsafe or negative values',()=>{
 assert.equal(assistantId('۱۲۳۴۵۶۷۸۹'),'123456789');for(const id of ['@name','-100','0','1e8','9007199254740992'])assert.equal(assistantId(id),null);
});
test('non-owner and group owner cannot grant, revoke or list',async()=>{
 const f=fixture();for(const u of [cb('assistants:confirm:200',300),msg('/assistant_add 200',300),cb('assistants:confirm:200',100,'group'),cb('assistants:revoke:200',300)])assert.equal(await f.run(u),true);
 assert.equal(f.writes.length,0);assert.equal(f.rows.size,0);
});
test('legacy commands and old confirm buttons cannot activate access',async()=>{
 const f=fixture();await f.run(msg('/assistant_add ۲۰۰'));await f.run(cb('assistants:confirm:200'));
 assert.equal(f.writes.length,0);assert.match(JSON.stringify(f.sent),/غیرفعال/);
});
test('owners cannot be downgraded and malformed payloads never write',async()=>{
 const f=fixture();for(const data of ['assistants:confirm:100','assistants:confirm:-100','assistants:revoke:100'])await f.run(cb(data));assert.equal(f.writes.length,0);
});
test('assistant permissions allow editorial work but deny settings, budgets and access management',()=>{
 for(const data of ['publish:a:1','approve:a:1','edit:caption:a','insta:export:a:c','botqueue:publish:a:1','botactivity:refresh'])assert.equal(assistantCallbackAllowed(data),true);
 for(const data of ['botsettings:auto','botusage:refresh','boterrors:retry:a:graphic','restorepub:a','assistants:confirm:200','unknown'])assert.equal(assistantCallbackAllowed(data),false);
});
test('authorization lookup fails closed',async()=>{
 const db={from(){return {select(){return this},eq(){return Promise.resolve({data:null,error:{code:'unavailable'}})}}}};
 await assert.rejects(activeAssistantIds(db),/assistant_access_lookup_failed/);
});
