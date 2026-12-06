import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {createDeskFile,advanceDesk,deskCanQueue,runDeskDraft} from '../supabase/functions/_shared/radin-editorial-desk.mjs';
const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64);
const id='ab000000-0000-4000-8000-000000000001';
const scope={itemId:id,revision:1,origin:'telegram_forward',sourceIdentity:'submitted:synthetic'};
const read={revision:1,beat:'society',format:'reported_news',takeaway:'زمان تازهٔ نشست',claims:[{id:'date',text:'نشست شنبه است',essential:true,evidenceLocator:'line 1'}]};
const s=(id,type,originId)=>({id,type,originId,url:'https://example.test/'+id,title:'Source '+id,reviewed:true,evidenceExcerpt:'نشست شنبه است'});
const research={revision:1,checked:true,sources:[s('p','primary','organizer')],claims:[{id:'date',verdict:'attributed',sourceIds:['p'],credit:'به اعلام دبیرخانه'}]};
const write={revision:1,beat:'society',title:'نشست شنبه برگزار می‌شود',body:'به اعلام دبیرخانه، نشست شنبه برگزار می‌شود.',caption:'به اعلام دبیرخانه، زمان نشست شنبه است.',claimIds:['date'],credits:{date:'به اعلام دبیرخانه'},contentHash:a};
const lab={revision:1,contentHash:a,assetHash:b,outputCount:1,format:'telegram_4_5',redrawn:true,logoClear:true,textInBounds:true,sourceNumbersPreserved:true,rightsChecked:true};
const editor={revision:1,explicit:true,contentHash:a,assetHash:b,payloadHash:c};
const desk=(f,name,data,who)=>advanceDesk(f,name,data,{actor:'verified:'+who,who});
test('a forward enters the specialist flow; only separate, revision-bound editor approval can queue',async()=>{
 const mk=data=>async()=>({data,actor:'trusted-adapter'});
 const file=createDeskFile(scope);
 const draft=await runDeskDraft(file,{read:mk(read),research:mk(research),write:mk(write),lab:mk(lab),checkpoint:async()=>true});
 assert.equal(draft.state,'awaiting_editor');assert.equal(deskCanQueue(draft.file,{revision:1,payloadHash:c}),false);
 assert.throws(()=>desk(draft.file,'editor',editor,'lab'),/desk_editor_signoff_required/);
 const sealed=desk(draft.file,'editor',editor,'human_editor');
 assert.equal(deskCanQueue(sealed,{revision:1,payloadHash:c}),true);
 assert.equal(deskCanQueue(sealed,{revision:2,payloadHash:c}),false);
 assert.equal(deskCanQueue(sealed,{revision:1,payloadHash:a}),false);
});
test('reposts are not independent; omitted facts, missing factual credit and failed lab checks never go forward',()=>{
 const r=desk(createDeskFile(scope),'read',read,'reader');
 const circular={...research,sources:[s('p','independent','same-wire'),s('q','independent','same-wire')],claims:[{id:'date',verdict:'confirmed',sourceIds:['p','q']}]};
 assert.throws(()=>desk(r,'research',circular,'verifier'),/desk_circular_confirmation/);
 const verified=desk(r,'research',research,'verifier');
 assert.throws(()=>desk(verified,'write',{...write,claimIds:[]},'writer'),/desk_material_claim_omitted/);
 assert.throws(()=>desk(verified,'write',{...write,credits:{}},'writer'),/desk_attribution_missing/);
 const crafted=desk(verified,'write',write,'writer');
 assert.throws(()=>desk(crafted,'lab',{...lab,sourceNumbersPreserved:false},'lab'),/desk_lab_rejected/);
});
test('database rejects direct queue and publish bypass until all stages and explicit hash-bound editor signoff',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon; create role authenticated; create role service_role;
 create table public.news_items(id uuid primary key,published boolean default false,editorial_revision integer not null default 1,
 review_status text default 'pending',publication_state text default 'idle',scheduled_at timestamptz,final_payload_hash text);
 create table public.publication_attempts(id serial primary key,item_id uuid,revision integer,state text default 'claimed');
 `);
 await db.exec(await readFile(new URL('../supabase/radin-editorial-desk-candidate.sql',import.meta.url),'utf8'));
 await db.query('insert into public.news_items(id,final_payload_hash) values($1,$2)',[id,c]);
 await db.query("select public.radin_register_desk($1,1,'telegram_forward','synthetic')",[id]);
 await assert.rejects(db.query("update public.news_items set scheduled_at=now() where id=$1",[id]),/radin_desk_approval_required/);
 await assert.rejects(db.query("insert into public.publication_attempts(item_id,revision) values($1,1)",[id]),/radin_desk_approval_required/);
 const go=async(stage,who,data,actor='worker')=>(await db.query('select public.radin_record_desk_stage($1,1,$2,$3,$4,$5::jsonb) as ok',[id,stage,actor,who,JSON.stringify(data)])).rows[0].ok;
 assert.equal(await go('editor','human_editor',editor,'telegram:42'),false);
 for(const [stage,who,data] of [['read','reader',read],['research','verifier',research],['write','writer',write],['lab','lab',lab]])assert.equal(await go(stage,who,data),true);
 assert.equal(await go('editor','human_editor',{...editor,payloadHash:a},'telegram:42'),false);
 assert.equal(await go('editor','human_editor',editor,'telegram:42'),true);
 await db.query("insert into public.publication_attempts(item_id,revision) values($1,1)",[id]);
 await db.query("update public.news_items set editorial_revision=2,final_payload_hash=$2 where id=$1",[id,b]);
 await assert.rejects(db.query("insert into public.publication_attempts(item_id,revision) values($1,2)",[id]),/radin_desk_approval_required/);
 await assert.rejects(db.query("update public.publication_attempts set state='sending' where item_id=$1",[id]),/radin_desk_approval_required/);
 }finally{await db.close();}
});

test('an unverified forwarded claim is held, not promoted to writing or design',async()=>{const r=await runDeskDraft(createDeskFile(scope),{read:async()=>({data:read,actor:'reader'}),research:async()=>({data:{...research,claims:[{id:'date',verdict:'unverified',sourceIds:[]}]},actor:'verifier'}),write:async()=>({data:write,actor:'writer'}),lab:async()=>assert.fail('never reaches design'),checkpoint:async()=>true});assert.equal(r.state,'held');assert.equal(r.reason,'desk_unverified_claim');assert.equal(r.file.stage,'research');});
test('web discovery never triggers without approval, and search leads are not verified claims',async()=>{
 const {discoverDeskLeads,collectResearchLeads}=await import('../supabase/functions/_shared/radin-desk-research.mjs');
 const f=desk(createDeskFile(scope),'read',read,'reader');
 await assert.rejects(discoverDeskLeads({file:f,model:'fixture-model',authorize:async()=>false,request:async()=>assert.fail('never billed')}),/desk_research_cost_not_approved/);
 const fixture={status:'completed',output:[{type:'message',content:[{type:'output_text',text:'claim https://injected.invalid'}]},{type:'web_search_call',status:'completed',action:{sources:[{url:'https://public.example.org/notice'},{url:'http://not-secure.example.org/a'},{url:'https://private.internal/secret'}]}}]};
 assert.deepEqual(collectResearchLeads(fixture),[{url:'https://public.example.org/notice',domain:'public.example.org',kind:'lead',verified:false}]);
 const found=await discoverDeskLeads({file:f,model:'fixture-model',authorize:async x=>x.revision===1&&x.operation==='editorial_research',request:async (url,options)=>{assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(JSON.parse(options.body).max_tool_calls,2);return Response.json(fixture);}});
 assert.equal(found[0].verified,false);
});
