import assert from "node:assert/strict";
import {test} from "node:test";
import {stepLongStudio} from "./studio_long_worker.mjs";
const plan={totalCharacters:6,parts:[{index:0,needsSpeech:true,text:"نمونه",characters:6},{index:1,needsSpeech:false,characters:0,text:""}]};
function setup(){
 let n=0,f=null,j=0;
 const rows=plan.parts.map(p=>({index:p.index,state:"pending"}));
 const io={currentRevision:async()=>2,planFingerprint:async()=>"fingerprint",readParts:async()=>rows,
  getFinal:async()=>f,claimJoin:async()=>++j===1,joinOrdered:async v=>{assert.deepEqual(v,["video-0","video-1"]);return "one-mp4";},
  saveFinal:async v=>Boolean(f=v),releaseJoin:async()=>--j,
  claimVoice:async i=>{rows[i].state="voice_claimed";return true;},makeVoice:async()=>{n++;return "voice";},
  saveVoice:async(i,x)=>{Object.assign(rows[i],{state:"voice_saved",audio:x});return true;},
  claimRender:async i=>{rows[i].state="render_claimed";return true;},releaseRender:async(i,state)=>{rows[i].state=state;},
  renderPart:async(p,a)=>{assert.equal(a,p.needsSpeech?"voice":null);return "video-"+p.index;},
  saveVideo:async(i,x)=>{Object.assign(rows[i],{state:"rendered",video:x});return true;}
 };
 const args={plan,io,approval:{mode:"private_free_preview",revision:2,textFingerprint:"fingerprint",maxCharacters:6}};
 return {args,count:()=>n};
}
test("resumes following a failed render and joins in original order without re-reading speech",async()=>{
 const {args,count}=setup();const step=()=>stepLongStudio(args);
 assert.equal((await step()).state,"audio_saved");
 const render=args.io.renderPart;args.io.renderPart=async()=>{throw Error("busy")};await assert.rejects(step(),/busy/);
 args.io.renderPart=render;
 assert.equal((await step()).state,"part_saved");assert.equal((await step()).state,"part_saved");
 assert.equal((await step()).state,"ready");assert.equal(count(),1);
});
test("never repeats a credit request with unknown outcome",async()=>{
 const {args}=setup();let calls=0;
 args.io.makeVoice=async()=>{calls++;throw Error("timeout");};await assert.rejects(stepLongStudio(args),/timeout/);
 assert.equal((await stepLongStudio(args)).state,"voice_outcome_unknown");assert.equal(calls,1);
});
test("changed or overbudget plan does not make speech",async()=>{
 const {args,count}=setup();args.approval.maxCharacters=5;
 assert.equal((await stepLongStudio(args)).state,"needs_approval");assert.equal(count(),0);
});
