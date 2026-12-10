import assert from "node:assert/strict";
import {test} from "node:test";
import {MARD_MODEL,synthesizeApprovedFreeVoice} from "./radin-mard-provider.mjs";

const voice="bxVBiHxj09PijwsG7yy8";
const lines=["خبر آزمایشی"];
const approval={state:"queued",private:true,voice,model:MARD_MODEL,approvedText:lines.join("\n"),
  kind:"free_preview",maxToman:0,approvedCharacters:1000};
const config={enabled:true,mode:"private_free_pilot",maxCharacters:1000,voiceId:voice};
const subscription={tier:"free",character_count:10,character_limit:1000,
  max_credit_limit_extension:0,current_overage:{amount:"0"}};

test("free TTS runs only after a verified no-overage free quota check",async()=>{
  const calls=[];
  const result=await synthesizeApprovedFreeVoice({config,apiKey:"test-key",approval,lines,claim:async()=>true,
    save:async()=>true,fetchImpl:async(url,options)=>{
      calls.push({url,options});
      return calls.length===1?{ok:true,json:async()=>subscription}:{ok:true,headers:new Headers(),json:async()=>({audio_base64:"A".repeat(64)})};
    }});
  assert.equal(calls.length,2);
  assert.match(calls[0].url,/\/v1\/user\/subscription$/u);
  assert.equal(calls[1].options.method,"POST");
  assert.equal(result.state,"timing_review");
});

for(const [name,patch] of [
  ["paid tier",{tier:"starter"}],
  ["overages enabled",{max_credit_limit_extension:1}],
  ["quota exhausted",{character_count:1000}],
]) test(`blocks TTS before provider generation when ${name}`,async()=>{
  const calls=[];
  await assert.rejects(()=>synthesizeApprovedFreeVoice({config,apiKey:"test-key",approval,lines,claim:async()=>true,
    save:async()=>true,fetchImpl:async(url)=>{
      calls.push(url);
      return {ok:true,json:async()=>({...subscription,...patch})};
    }}),{message:"free_voice_plan_or_quota_blocked"});
  assert.equal(calls.length,1);
});

for(const status of [401,403,429,503]) test(`blocks TTS when quota preflight returns ${status}`,async()=>{
  const calls=[];
  await assert.rejects(()=>synthesizeApprovedFreeVoice({config,apiKey:"test-key",approval,lines,claim:async()=>true,
    save:async()=>true,fetchImpl:async(url)=>{calls.push(url);return {ok:false,status};}}),
    {message:`free_voice_quota_http_${status}`});
  assert.equal(calls.length,1);
});
