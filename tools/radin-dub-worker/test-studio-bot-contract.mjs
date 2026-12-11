import assert from "node:assert/strict";
import { test } from "node:test";
import {buildStudioSpeechPlan,getStudioDraft,toStudioNarration,toStudioWordGroups,studioPacket} from "./studio_bot_contract.mjs";
const job={state:"review",source_path:"ig/5/example.mp4",source_revision:1,style_revision:2,rendered_style_revision:2,actor_id:5,duration:49,
 translation:{lines_fa:["حالت هواپیما روشنه.","کد ورود از کجا میاد؟"]},
 transcript:{segments:[{start:0,end:1.5,text:"Airplane mode is on."},{start:1.5,end:3,text:"Where does the code come from?"}]}};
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
test("caption fragments inside one spoken sentence become one speech unit",()=>{
 const plan=buildStudioSpeechPlan(["شمارۀ ۱۲","امروز اعلام","شد."],[
  {start:0,end:.5,text:"Number twelve"},{start:.5,end:1.1,text:"was announced"},{start:1.1,end:1.6,text:"today."}
 ],null,3);
 assert.equal(plan.units.length,1);
 assert.deepEqual(plan.units[0].lineIndexes,[0,1,2]);
 assert.equal(plan.units[0].text,"شمارۀ ۱۲ امروز اعلام شد.");
 assert.deepEqual(plan.issues,[]);
});
test("speech units split on pause, sentence end and explicit speaker change",()=>{
 const plan=buildStudioSpeechPlan(["اول.","دوم", "سوم", "چهارم"],[
  {start:0,end:.4,text:"First."},{start:.4,end:.8,text:"Second"},
  {start:1.2,end:1.6,text:"Third",speaker_id:"a"},{start:1.6,end:2,text:"Fourth",speaker_id:"b"}
 ],null,3);
 assert.deepEqual(plan.units.map(u=>u.lineIndexes),[[0],[1],[2],[3]]);
});
test("source timings fail closed for empty speech, bad range and overlapping speakers",()=>{
 assert.throws(()=>buildStudioSpeechPlan(["الف"],[{start:0,end:0,text:""}],null,2),/studio_source_timing_invalid/);
 assert.throws(()=>buildStudioSpeechPlan(["الف"],[{start:0,end:2.1,text:"word"}],null,2),/studio_source_timing_invalid/);
 assert.throws(()=>buildStudioSpeechPlan(["الف","ب"],[
  {start:0,end:1,text:"one",speaker_id:"a"},{start:.8,end:1.2,text:"two",speaker_id:"b"}
 ],null,2),/studio_source_timing_invalid/);
});
test("saved per-line word cues merge into a sentence and map back to source time",()=>{
 const plan=buildStudioSpeechPlan(["عدد ۴۲", "ثبت شد."],[
  {start:2,end:2.5,text:"number forty-two"},{start:2.5,end:3,text:"was recorded."}
 ],null,4);
 const cues=[
  {startMs:0,endMs:450,words:[{text:"عدد",startMs:0,endMs:200},{text:"۴۲",startMs:210,endMs:450}]},
  {startMs:470,endMs:900,words:[{text:"ثبت",startMs:470,endMs:650},{text:"شد",startMs:670,endMs:900}]}
 ];
 const n=toStudioNarration(cues,plan,4);
 assert.deepEqual(n.speech,[[0,900,2000,3000]]);
 assert.deepEqual(n.groups.flat().map(w=>w[0]),["عدد","۴۲","ثبت","شد"]);
});
