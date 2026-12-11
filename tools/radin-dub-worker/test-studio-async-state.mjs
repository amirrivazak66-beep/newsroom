import assert from "node:assert/strict";
import {test} from "node:test";
import {driveStudioAsync,parseCachedStudioManifest,STUDIO_ASYNC_LEASE_MS} from "./studio_async_state.mjs";
const initial={state:"studio_async_queued",attempts:0};
function fixture(v={}){
 let state=structuredClone(initial),posts=0,sends=0,now=1e6;
 const options={get row(){return {details:structuredClone(state)}},get now(){return now},
  ready:async()=>false,readManifest:async()=>({private:true}),hasSynthesis:async()=>true,
  sendOnce:async()=>{sends++;return "delivered";},
  cas:async(old,patch)=>{if(JSON.stringify(old)!==JSON.stringify(state))return null;
    state={...state,...patch};return structuredClone(state);},
  dispatch:async()=>{posts++;return 202;},...v};
 return {step:()=>driveStudioAsync({...options,row:{details:structuredClone(state)},now}),
  stats:()=>({posts,sends,state}),tick:x=>{now+=x;}};
}
test("a dispatch is released from a long-lived HTTP call and persisted before posting",async()=>{
 const x=fixture();assert.equal(await x.step(),"dispatched");
 assert.equal(x.stats().state.state,"studio_async_waiting");
 assert.equal(await x.step(),"waiting");assert.equal(x.stats().posts,1);
});
test("concurrent cron ticks claim only one render dispatch",async()=>{
 const x=fixture();await Promise.all([x.step(),x.step(),x.step()]);assert.equal(x.stats().posts,1);
});
test("stored completed MP4 is delivered without calling renderer or speech provider",async()=>{
 const x=fixture({ready:async()=>true,readManifest:async()=>assert.fail("no manifest required")});
 assert.equal(await x.step(),"delivered");assert.equal(x.stats().posts,0);assert.equal(x.stats().sends,1);
});
test("expired leases are bounded, reusing cached voice only",async()=>{
 const x=fixture();for(let i=0;i<5;i++){assert.equal(await x.step(),"dispatched");x.tick(STUDIO_ASYNC_LEASE_MS+1);}
 assert.equal(await x.step(),"exhausted");assert.equal(x.stats().posts,5);
});
test("no synthesis receipt means no rendering, never regenerate",async()=>{
 const x=fixture({hasSynthesis:async()=>false});assert.equal(await x.step(),"no_synthesis");assert.equal(x.stats().posts,0);
});
test("cached manifest is parsed from actual storage Blob, without a json method",async()=>{
 const p={parts:3,cues:[]};
 assert.deepEqual(await parseCachedStudioManifest(new Blob([JSON.stringify(p)])),p);
 await assert.rejects(parseCachedStudioManifest(new Blob(["not json"])),/studio_audio_manifest/);
});

test("cron cannot re-dispatch while a slow legitimate render is still running",async()=>{
 const x=fixture();assert.equal(await x.step(),"dispatched");x.tick(251000);
 assert.equal(await x.step(),"waiting");assert.equal(x.stats().posts,1);
});
test("renderer rejects a line that cannot fit its source dialogue window without resynthesis",async()=>{
 const x=fixture({dispatch:async()=>422});
 assert.equal(await x.step(),"timing_rejected");
 assert.equal(x.stats().state.state,"studio_async_render_rejected");
 assert.equal(x.stats().state.worker_code,422);
});
