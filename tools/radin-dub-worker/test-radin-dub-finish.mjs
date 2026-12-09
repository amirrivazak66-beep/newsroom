import test from "node:test";
import assert from "node:assert/strict";
import {finishStoredDub} from "./radin-dub-finish.mjs";
const job={id:"f4714596-9208-48a4-a528-e3ae72ff0894",actor:"987654",jobId:"117a2778-5dad-4685-bb33-dec0cd809ba9",sourceHash:"d".repeat(64),sourceRevision:1,styleRevision:2,audioAsset:"stored.wav",state:"audio_ready"};
const preview={...job,chatType:"private",publicationState:"idle",approved:true,videoSha:"e".repeat(64),sourceAsset:"cached.mp4",seconds:54,width:720,height:1280,aspect:"9:16",topic:"science"};
const out={videoSha:preview.videoSha,seconds:54.02,width:720,height:1280,aspect:"9:16",sha256:"f".repeat(64),assetId:"rendered.mp4",bytes:123456};
const resp={ok:true,result:{chat:{id:987654,type:"private"},message_id:123,document:{file_id:"abc",file_size:out.bytes}}};
function f(){
 const observed=[];
 let state="audio_ready";
 const ctx={job,loadCurrent:async()=>preview,claim:async(j,a,b)=>{if(state!==a)return false;state=b;observed.push(b);return true},
 render:async({topic})=>{observed.push(topic);return out},
 store:async(j,output,a,b)=>{if(state!==a)return null;state=b;return {...j,output,state:b}},
 mark:async(j,a,b)=>{if(state!==a)return false;state=b;observed.push(b);return true},
 sendDocument:async r=>{assert.equal(r.chatId,job.actor);assert.equal(r.format,"document");return resp}};
 return {ctx,observed};
}
test("uses stored narration and sends unchanged private MP4 as document",async()=>{
 const {ctx,observed}=f();
 assert.deepEqual(await finishStoredDub(ctx),{state:"delivered"});
 assert.deepEqual(observed,["rendering","science","sending","delivered"]);
});
test("rejects mismatched geometry and has no path back to paid synthesis",async()=>{
 const {ctx,observed}=f();ctx.render=async()=>({...out,height:720});
 await assert.rejects(finishStoredDub(ctx),/render_stopped_no_new_generation/);
 assert.deepEqual(observed,["rendering","render_failed"]);
});
test("paused or already published source cannot use old approved recording",async()=>{
 const {ctx,observed}=f();ctx.loadCurrent=async()=>({...preview,publicationState:"sent"});
 await assert.rejects(finishStoredDub(ctx),/dub_source_changed/);
 assert.deepEqual(observed,[]);
});
test("missing Telegram receipt is left unknown and not retried",async()=>{
 const {ctx,observed}=f();ctx.sendDocument=async()=>({...resp,result:{...resp.result,chat:{id:9,type:"channel"}}});
 await assert.rejects(finishStoredDub(ctx),/dub_delivery_unknown_no_retry/);
 assert.equal(observed.at(-1),"send_unknown");
 await assert.rejects(finishStoredDub({...ctx,job:{...job,state:"send_unknown"}}),/dub_not_ready/);
});
test("sensitive subject does not play music",async()=>{
 const {ctx}=f();ctx.loadCurrent=async()=>({...preview,sensitive:true});ctx.render=async r=>{assert.equal(r.noMusic,true);return out;};
 assert.equal((await finishStoredDub(ctx)).state,"delivered");
});
test("music policy changes during rendering prevent delivery of the stored result",async()=>{
 const {ctx,observed}=f();
 let reads=0;
 ctx.loadCurrent=async()=>++reads===1?preview:{...preview,musicEnabled:false};
 ctx.sendDocument=async()=>assert.fail("no output should be delivered");
 await assert.rejects(finishStoredDub(ctx),/dub_music_policy_changed/);
 assert.deepEqual(observed,["rendering","science"]);
});
test("an existing dub receipt must match the current music policy before delivery",async()=>{
 const {ctx}=f();
 ctx.job={...job,state:"dub_ready",output:{...out,musicPolicy:"science"}};
 ctx.loadCurrent=async()=>({...preview,topic:"obituary"});
 ctx.sendDocument=async()=>assert.fail("no output should be delivered");
 await assert.rejects(finishStoredDub(ctx),/dub_music_policy_changed/);
});
