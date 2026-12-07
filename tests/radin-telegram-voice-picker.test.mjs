import test from "node:test";
import assert from "node:assert/strict";
import {voicePickerButton,voicePickerCallback} from "../supabase/functions/_shared/radin-telegram-voice-picker.mjs";
const jobId="89b7b2c5-be87-4a56-a089-8c8acd9722da",actor="100001";
const options=["cedar","marin"],now=1700000000000;
const ids=options.map((_,i)=>"42f5814a-9b76-424c-b99b-23fa1090688"+i);
const update=(data,chat=actor,type="private",from=actor)=>({callback_query:{data,message:{chat:{id:chat,type}},from:{id:from}}});
function fixture(){
  const sent=[],audio=[],offered=new Map();
  let quotes=0,syntheses=0,claims=0;
  let p={actor,jobId,chatType:"private",state:"review",publicationState:"idle",sourceRevision:2,styleRevision:3,renderedStyleRevision:3,
    lines:[{startMs:0,endMs:7000,text:"این یک نمونهٔ فارسی است."}]};
  const clips=ids.map(id=>({id,approved:true,locale:"fa-IR",seconds:6,telegramFileId:"cached_private_voice_"+id}));
  const svc={ready:true,label:"Never visible",publicSlot:1,voices:options,publicVoices:Object.fromEntries(options.map((v,i)=>[v,{slot:i+1,preview:clips[i]}])),
    quote:async()=>{quotes++;return {maxToman:3600,tariffVersion:"v1",validUntil:now+5e4}},synthesize:async()=>{syntheses++;throw Error("must not synthesize");}};
  const ctx={enabled:true,authorized:true,registry:{"hidden-provider":svc},now:()=>now,readPreview:async()=>p,send:async x=>sent.push(x),
    readApprovedSample:async id=>clips.find(c=>c.id===id),sendAudio:async x=>audio.push(x),persist:async q=>{offered.set(q.id,q);return true},
    openQuote:async ({id,actor})=>{const q=offered.get(id);return q?.actor===actor?q:null},
    claim:async q=>{if(claims)return false;claims++;return offered.get(q.id)?.voice===q.voice;}};
  return {ctx,svc,p,sent,audio,offered,counts:()=>[quotes,syntheses,claims],updatePreview:patch=>p={...p,...patch}};
}
test("gate requires two separate approved samples on enabled eligible job",()=>{
  const {ctx,svc}=fixture();
  assert.ok(voicePickerButton(jobId,ctx));
  assert.equal(voicePickerButton(jobId,{...ctx,enabled:false}),null);
  svc.publicVoices.marin.preview=svc.publicVoices.cedar.preview;
  assert.equal(voicePickerButton(jobId,ctx),null);
  svc.voices=["cedar"];
  assert.equal(voicePickerButton(jobId,ctx),null);
});
test("private menu shows two alternatives with provider names hidden and 64 byte callbacks",async()=>{
  const t=fixture();
  await voicePickerCallback(update("rn1:open:"+jobId),t.ctx);
  assert.equal(t.sent[0].replyMarkup.inline_keyboard.length,2);
  assert.match(t.sent[0].text,/رایگان/);
  assert.doesNotMatch(JSON.stringify(t.sent),/hidden-provider|cedar|marin/i);
  for(const row of t.sent[0].replyMarkup.inline_keyboard)for(const b of row)assert.ok(Buffer.byteLength(b.callback_data)<=64);
  assert.deepEqual(t.counts(),[0,0,0]);
});
test("sample replays cached Telegram audio only and is never billed",async()=>{
  const t=fixture();
  await voicePickerCallback(update("rn1:listen:"+jobId+":1:2"),t.ctx);
  assert.equal(t.audio[0].chatId,actor);
  assert.equal(t.audio[0].fileId,"cached_private_voice_"+ids[1]);
  assert.match(t.audio[0].caption,/رایگان/);
  assert.deepEqual(t.counts(),[0,0,0]);
});
test("selecting a voice only creates a quote; owner must confirm mapped voice",async()=>{
  const t=fixture();
  await voicePickerCallback(update("rn1:pick:"+jobId+":1:2"),t.ctx);
  assert.match(t.sent[0].text,/۳٬۶۰۰ تومان/);
  const [quoted]=t.offered.values();
  assert.equal(quoted.voice,"marin");
  assert.deepEqual(t.counts(),[1,0,0]);
  const confirm=t.sent[0].replyMarkup.inline_keyboard[0][0].callback_data;
  await voicePickerCallback(update(confirm),t.ctx);
  await voicePickerCallback(update(confirm),t.ctx);
  assert.deepEqual(t.counts(),[3,0,1]);
  assert.match(t.sent[2].text,/قبلاً ثبت/);
});
test("events from group, another user's chat or revoked role do not read/send/quote",async()=>{
  const t=fixture();
  t.ctx.readPreview=async()=>{throw Error("must not read")};
  const data="rn1:listen:"+jobId+":1:2";
  await voicePickerCallback(update(data,actor,"group"),t.ctx);
  await voicePickerCallback(update(data,actor,"private","100002"),t.ctx);
  await voicePickerCallback(update(data),{...t.ctx,authorized:false});
  assert.equal(t.sent.length+t.audio.length,0);
  assert.deepEqual(t.counts(),[0,0,0]);
});
test("changed subtitle style invalidates an old quote",async()=>{
  const t=fixture();
  await voicePickerCallback(update("rn1:pick:"+jobId+":1:2"),t.ctx);
  t.updatePreview({sourceRevision:3,styleRevision:4,renderedStyleRevision:4});
  await voicePickerCallback(update(t.sent[0].replyMarkup.inline_keyboard[0][0].callback_data),t.ctx);
  assert.deepEqual(t.counts(),[1,0,0]);
});
test("missing and stale samples never fall back to paid generation",async()=>{
  const t=fixture();
  t.ctx.readApprovedSample=async()=>null;
  await voicePickerCallback(update("rn1:listen:"+jobId+":1:2"),t.ctx);
  assert.match(t.sent[0].text,/دسترس نیست/);
  assert.equal(t.audio.length,0);
  assert.deepEqual(t.counts(),[0,0,0]);
});
