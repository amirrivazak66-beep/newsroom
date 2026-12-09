import assert from "node:assert/strict";
import { test } from "node:test";
import { MARD_MODEL, MARD_VOICE_ID, synthesizeApprovedMard, synthesizeApprovedFreeVoice } from "./radin-mard-provider.mjs";
const lines = ["حالت هواپیما روشن است.", "برنامه احراز هویت شما همچنان کد تولید می‌کند.", "و وب‌سایت هم آن عدد را می‌داند."];
const characters = Array.from(lines.join("\n"));
const timing = {
  characters,
  character_start_times_seconds:characters.map((_,i)=>i/50),
  character_end_times_seconds:characters.map((_,i)=>(i+1)/50)
};
function fixture() {
  const calls = [], receipts = [];
  let claims=0;
  const args = {
    enabled:true, apiKey:"test-only", lines,
    approval:{private:true,state:"queued",voice:MARD_VOICE_ID,model:MARD_MODEL,
      approvedText:lines.join("\n"), maxToman:9000, verifiedPriceCeilingToman:8500},
    claim:async()=>++claims===1,
    save:async(_, receipt)=>{receipts.push(receipt);return true;},
    fetchImpl:async(url, init)=>{
      calls.push({url, init});
      return {ok:true,headers:{get:()=>"request-1"},json:async()=>({audio_base64:"AAAA".repeat(32),alignment:timing})};
    }
  };
  return {args,calls,receipts};
}
test("submits exact approved Persian lines only to fixed Mard endpoint, saves timings and audio",async()=>{
  const {args,calls,receipts}=fixture();
  assert.deepEqual(await synthesizeApprovedMard(args),{state:"timing_ready",cueCount:3});
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,"https://api.elevenlabs.io/v1/text-to-speech/vJZ82xJdoy9JqX5RmoBD/with-timestamps?output_format=mp3_44100_128");
  assert.deepEqual(JSON.parse(calls[0].init.body),{text:lines.join("\n"),model_id:"eleven_v4",language_code:"fa"});
  assert.deepEqual(receipts[0].cues.map(c=>c.text),lines);
  assert.ok(receipts[0].cues[0].endMs < receipts[0].cues[1].startMs);
  assert.equal(receipts[0].providerRequestId,"request-1");
  assert.deepEqual(receipts[0].cues[0].words.map(w=>w.text),lines[0].split(" "));
});
test("rejects disabled pilot, missing secret, stale text, excess price and wrong voice before request",async()=>{
  const {args,calls}=fixture();
  for (const [next,rx] of [
    [{...args,enabled:false},/disabled/], [{...args,apiKey:""},/secret_missing/],
    [{...args,lines:["متن تازه"]},/approval_invalid/],
    [{...args,approval:{...args.approval,maxToman:8499}},/approval_invalid/],
    [{...args,approval:{...args.approval,voice:"different"}},/approval_invalid/]
  ]) await assert.rejects(synthesizeApprovedMard(next),rx);
  assert.equal(calls.length,0);
});
test("after a network failure a second worker cannot call synthesis again",async()=>{
  const {args}=fixture();
  let requests=0;
  args.fetchImpl=async()=>{requests++;throw new Error("timeout");};
  await assert.rejects(synthesizeApprovedMard(args),/unconfirmed_no_retry/);
  await assert.rejects(synthesizeApprovedMard(args),/already_claimed/);
  assert.equal(requests,1);
});
test("a paid file with invalid alignment is preserved for review without a retry",async()=>{
  const {args,receipts}=fixture();
  args.fetchImpl=async()=>({ok:true,json:async()=>({audio_base64:"AAAA".repeat(32),alignment:{...timing,
    characters:["X",...characters.slice(1)]}})});
  assert.deepEqual(await synthesizeApprovedMard(args),{state:"timing_review",cueCount:0});
  assert.equal(receipts[0].cues,null);
  assert.equal(receipts[0].audioBase64.length,128);
});
test("failed persistence remains claimed and cannot lead to second synthesis",async()=>{
  const {args,calls}=fixture();
  args.save=async()=>false;
  await assert.rejects(synthesizeApprovedMard(args),/storage_unconfirmed_no_retry/);
  await assert.rejects(synthesizeApprovedMard(args),/already_claimed/);
  assert.equal(calls.length,1);
});

const testVoice="ServerOwnedTestVoice9";
function freeFixture() {
  const {args,calls,receipts}=fixture();let claims=0;
  args.config={enabled:true,mode:"private_free_pilot",voiceId:testVoice,maxCharacters:500};
  Object.assign(args.approval,{voice:testVoice,kind:"free_preview",maxToman:0,approvedCharacters:500});
  args.claim=async (approval, cost)=>{assert.equal(cost.characters,characters.length);return ++claims===1;};
  return {args,calls,receipts};
}
test("private designed voice uses exact text and returns word timestamps",async()=>{
  const {args,calls,receipts}=freeFixture();
  assert.deepEqual(await synthesizeApprovedFreeVoice(args),{state:"timing_ready",cueCount:3});
  assert.match(calls[0].url,new RegExp("/"+testVoice+"/with-timestamps"));
  assert.equal(receipts[0].voice,testVoice);
  assert.equal(receipts[0].characters,characters.length);
  assert.equal(receipts[0].cues[0].words[0].text,"حالت");
});
test("private server-owned voice cannot switch to Mard or spend without a reservation",async()=>{
  const {args,calls}=freeFixture();
  for(const [next,rx] of [
    [{...args,config:{...args.config,voiceId:MARD_VOICE_ID}},/config_invalid/],
    [{...args,approval:{...args.approval,voice:"AnotherVoice0123"}},/approval_invalid/],
    [{...args,approval:{...args.approval,private:false}},/approval_invalid/],
    [{...args,approval:{...args.approval,maxToman:1}},/approval_invalid/],
    [{...args,approval:{...args.approval,approvedCharacters:2}},/approval_invalid/],
    [{...args,config:{...args.config,maxCharacters:1}},/approval_invalid/],
    [{...args,claim:async()=>false},/claim_denied/]
  ]) await assert.rejects(synthesizeApprovedFreeVoice(next),rx);
  assert.equal(calls.length,0);
});
test("402 is terminal; no second synthesis for the same approval",async()=>{
  const {args}=freeFixture();let calls=0;
  args.fetchImpl=async()=>{calls++;return {status:402,ok:false};};
  await assert.rejects(synthesizeApprovedFreeVoice(args),/plan_or_quota_blocked/);
  await assert.rejects(synthesizeApprovedFreeVoice(args),/claim_denied/);
  assert.equal(calls,1);
});
