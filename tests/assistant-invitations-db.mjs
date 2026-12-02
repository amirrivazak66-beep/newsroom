import {handleAssistantFlow} from '../supabase/functions/_shared/assistant-access.mjs';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
await db.exec(readFileSync(new URL('../supabase/assistant-access.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('../supabase/assistant-invitations.sql',import.meta.url),'utf8'));
await db.exec('set role service_role');
const hash=n=>String(n).padStart(64,'a');
const rpc=async(name,...args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as r`,args)).rows[0].r;
const create=async(n,owner=100)=>rpc('create_assistant_invitation',owner,'request-'+n,hash(n));
const bind=async(n,candidate=200)=>rpc('bind_assistant_invitation',hash(n),candidate,hash(1000+n));
const verify=async(id,candidate,n)=>rpc('verify_assistant_invitation',id,candidate,hash(1000+n));
let invite=await create(1);assert.equal(invite.status,'open');assert.equal((await create(1)).id,invite.id);
assert.equal((await bind(1)).status,'pending');assert.equal((await bind(1)).status,'already_pending');assert.equal((await bind(1,201)).status,'unavailable');
assert.equal((await verify(invite.id,201,1)).status,'unavailable');
assert.equal((await db.query('select count(*)::int as n from telegram_assistants')).rows[0].n,0);
assert.equal((await verify(invite.id,200,1)).status,'verified');assert.equal((await verify(invite.id,200,1)).status,'unavailable');
assert.equal((await db.query('select active from telegram_assistants where telegram_user_id=200')).rows[0].active,true);
invite=await create(2);await bind(2,202);
for(let n=0;n<5;n++){const r=await verify(invite.id,202,99);assert.equal(r.status,n===4?'locked':'wrong');}
assert.equal((await verify(invite.id,202,2)).status,'unavailable');
assert.equal((await db.query('select count(*)::int as n from telegram_assistants where telegram_user_id=202')).rows[0].n,0);
invite=await create(3);await bind(3,203);await db.query("update telegram_assistant_invitations set expires_at=now()-interval '1 second' where id=$1",[invite.id]);assert.equal((await verify(invite.id,203,3)).status,'unavailable');assert.equal((await bind(3)).status,'expired');
invite=await create(4);await bind(4,204);await db.query("update telegram_assistant_invitations set status='cancelled' where id=$1",[invite.id]);assert.equal((await verify(invite.id,204,4)).status,'unavailable');
const previous=await create(5);await bind(5,205);const next=await create(6);await bind(6,205);assert.equal((await verify(previous.id,205,5)).status,'unavailable');assert.equal((await verify(next.id,205,6)).status,'verified');
invite=await create(7);assert.equal((await bind(7,100)).status,'unavailable');
// Atomic rollback: a failed grant cannot consume an invitation.
invite=await create(8);await bind(8,208);await db.exec('reset role; revoke insert on telegram_assistants from service_role; set role service_role');
await assert.rejects(verify(invite.id,208,8));assert.equal((await db.query('select status from telegram_assistant_invitations where id=$1',[invite.id])).rows[0].status,'pending');
await db.exec('reset role; grant insert on telegram_assistants to service_role; set role service_role');assert.equal((await verify(invite.id,208,8)).status,'verified');
await create(9);await create(10);assert.equal((await create(11)).status,'rate_limited');
for(const role of ['anon','authenticated']){
 await db.exec('reset role; set role '+role);
 await assert.rejects(db.query('select * from telegram_assistant_invitations'));
 await assert.rejects(rpc('verify_assistant_invitation',invite.id,208,hash(1008)));
 await assert.rejects(rpc('create_assistant_invitation',100,'forged',hash(900)));
}

await db.exec('reset role; set role service_role');
// Exercise the actual bot flow against the real SQL functions, with Telegram delivery mocked.
const messages=[];
const adapter={
 async rpc(name,args){try{return {data:await rpc(name,...Object.values(args)),error:null}}catch(e){return {data:null,error:e}}},
 from(table){assert.ok(['telegram_assistants','telegram_assistant_invitations'].includes(table));const filters=[],params=[];let fields='*',set=null;
 const q={select(value){fields=value;return q},eq(key,value){params.push(value);filters.push(key+'=$'+params.length);return q},gt(key,value){params.push(value);filters.push(key+'>$'+params.length);return q},in(key,values){params.push(values);filters.push(key+'=any($'+params.length+')');return q},order(){return q},limit(){return q},update(value){set=value;return q},
 async then(resolve){try{let sql='select '+fields+' from '+table;if(set){const assigns=Object.entries(set).map(([k,v])=>{params.push(v);return k+'=$'+params.length});sql='update '+table+' set '+assigns.join(',');}if(filters.length)sql+=' where '+filters.join(' and ');const result=await db.query(sql,params);return resolve({data:result.rows,error:null});}catch(e){return resolve({data:null,error:e})}},
 async maybeSingle(){const r=await q;return {...r,data:r.data?.[0]||null}}};return q;}
};
const send=async(method,body)=>{messages.push({method,body});return {response:{ok:true},result:{ok:true,result:{username:'newsroom_test_bot'}}}};
const flow=update=>handleAssistantFlow({db:adapter,telegram:send,answerCallback:async()=>{},update,ownerIds:['901'],invitationSecret:'test-secret-never-in-production'});
const message=(text,id)=>({message:{text,from:{id,first_name:'Test'},chat:{id,type:'private'}}});
const callback=(data,id=901)=>({callback_query:{id:'test-new-invite',data,from:{id},message:{chat:{id,type:'private'}}}});
await flow(callback('assistants:invite'));
const link=messages.find(x=>x.body.text?.includes('?start=assistant_')).body.text.match(/assistant_[a-f0-9]{32}/)[0];
await flow(message('/start '+link,902));
const codeMessage=messages.find(x=>x.body.text?.includes('کد یک‌بارمصرف:'));
assert.equal(String(codeMessage.body.chat_id),'901');const otp=codeMessage.body.text.match(/کد یک‌بارمصرف: ([0-9]{6})/)[1];
assert.ok(!messages.some(x=>String(x.body.chat_id)==='902'&&x.body.text?.includes(otp)));
assert.equal((await db.query('select count(*)::int as n from telegram_assistants where telegram_user_id=902')).rows[0].n,0);
await flow(message(otp,903));assert.equal((await db.query('select count(*)::int as n from telegram_assistants where telegram_user_id=903')).rows[0].n,0);
await flow(message(otp,902));assert.equal((await db.query('select active from telegram_assistants where telegram_user_id=902')).rows[0].active,true);
await flow(callback('assistants:revoke:902'));assert.equal((await db.query('select active from telegram_assistants where telegram_user_id=902')).rows[0].active,false);
await flow(message(otp,902));assert.equal((await db.query('select active from telegram_assistants where telegram_user_id=902')).rows[0].active,false);
console.log('PASS: full invitation bot flow, owner-only OTP delivery, account binding, activation, revocation and replay denial');
await db.close();console.log('PASS: invite expiry, account binding, single use, idempotence, five-attempt lock, cancellation, replacement, atomic rollback, owner rate limit and public API denial');
