import assert from "node:assert/strict";
import { test } from "node:test";
import { studioReadObject, studioOfferState } from "./studio_preflight.mjs";
const path="private-studio/test/final.mp4";
test("no cached file is expected on every fresh video",async()=>{
 const bucket={list:async(prefix,q)=>{assert.equal(prefix,"private-studio/test");assert.equal(q.search,"final.mp4");return {data:[{id:"x",name:"final.mp4.unrelated"}]};},download:async()=>assert.fail("no download of absent asset")};
 assert.equal(await studioReadObject(bucket,path),null);
});
test("existing cached audio or video is reused",async()=>{
 const bucket={list:async()=>({data:[{id:"x",name:"final.mp4"}]}),download:async p=>{assert.equal(p,path);return {data:"existing asset"};}};
 assert.equal(await studioReadObject(bucket,path),"existing asset");
});
test("storage outage or access error is never treated as cache miss",async()=>{
 for(const b of [{list:async()=>({error:"Access denied"})},{list:async()=>({data:[{id:"x",name:"final.mp4"}]}),download:async()=>({error:"network"})}])
  await assert.rejects(studioReadObject(b,path),/studio_storage_read_unavailable/);
});
test("a previous pre-synthesis error shows the approval button again when no locks exist",async()=>{
 for(const error of ["studio_storage_read_unavailable","studio_renderer_not_ready","studio_source_unavailable"])
  assert.equal(await studioOfferState(error,async()=>false),"ready");
});
test("an existing synthesis, render or delivery lock cannot reopen generation",async()=>{
 for(const lock of ["synthesis","render","delivery"])
  assert.equal(await studioOfferState("studio_storage_read_unavailable",async k=>k===lock),"studio_storage_read_unavailable");
});
test("quota failure is not retried; uncertain lock reads fail closed",async()=>{
 assert.equal(await studioOfferState("free_voice_plan_or_quota_blocked",async()=>assert.fail("not recoverable")),"free_voice_plan_or_quota_blocked");
 await assert.rejects(studioOfferState("studio_storage_read_unavailable",async()=>{throw Error("storage");}),/storage/);
});