import assert from "node:assert/strict";
import { test } from "node:test";
import {getStudioDraft,toStudioWordGroups,studioPacket} from "./studio_bot_contract.mjs";
const job={state:"review",source_path:"ig/5/example.mp4",source_revision:1,style_revision:2,rendered_style_revision:2,actor_id:5,duration:49,translation:{lines_fa:["حالت هواپیما روشنه.","کد ورود از کجا میاد؟"]}};
const item={editorial_revision:1,publication_state:"idle",telegram_chat_id:"5"};
test("uses exact reviewed subtitle text as an immutable preview draft",()=>{
 const d=getStudioDraft(job,item);
 assert.equal(d.text,job.translation.lines_fa.join("\n"));
 assert.equal(d.characters,Array.from(d.text).length);
});
test("rejects stale drafts, nonowner, oversize and processing beyond the private limit",()=>{
 for(const [j,i] of [[job,{...item,editorial_revision:2}],[job,{...item,telegram_chat_id:6}],[{...job,duration:61},item],
 [{...job,translation:{lines_fa:Array(50).fill("یک متن بسیار بلند بالاتر از سقف آزمایشی")}},item],
 [{...job,source_path:"ig/6/example.mp4"},item]])assert.throws(()=>getStudioDraft(j,i));
});
test("goldline packets preserve decimal numbers and require ordered timings",async()=>{
 const cues=[{words:[{text:"۲.۳",startMs:0,endMs:210},{text:"ثانیه.",startMs:220,endMs:480}]}];
 const groups=toStudioWordGroups(cues);
 assert.deepEqual(groups,[[["۲.۳",0,210],["ثانیه",220,480]]]);
 assert.throws(()=>toStudioWordGroups([{words:[...cues[0].words,...cues[0].words]}]));
 const v=new Uint8Array(40);v.set(new TextEncoder().encode("ftyp"),4);
 const p=new Uint8Array(await studioPacket(v,new Uint8Array(1000),groups).arrayBuffer());
 const sz=new DataView(p.buffer).getUint32(0);
 assert.deepEqual(JSON.parse(new TextDecoder().decode(p.slice(8,8+sz))),{groups,topic:"general"});
});
