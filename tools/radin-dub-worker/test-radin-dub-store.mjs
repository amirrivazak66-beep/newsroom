import test from "node:test";
import assert from "node:assert/strict";
import {createDubStore} from "./radin-dub-store.mjs";
const job={id:"test",actor:"987654",jobId:"x",sourceRevision:7,styleRevision:8,
 sourceHash:"hash",provider:"same",voice:"cedar",maxToman:900,tariffVersion:"v1",state:"audio_ready"};
function fake(start="audio_ready"){
 let state=start;
 const writes=[];
 let current;
 const db={from:()=>({
  update:(patch)=>{current=patch;return {match:(ident)=>({select:async()=>{
   writes.push([current,ident]);if(ident.state!==state)return {data:[]};
   state=current.state;return {data:[{id:job.id}]};
  }})}}
 })};
 return {store:createDubStore(db),writes};
}
test("checkpoint compares owner voice revision price and previous state atomically",async()=>{
 const {store,writes}=fake();
 assert.equal(await store.claim(job,"audio_ready","rendering"),true);
 assert.equal(await store.claim(job,"audio_ready","rendering"),false);
 assert.deepEqual(writes[0][1],{id:"test",actor:"987654",job_id:"x",source_revision:7,style_revision:8,source_hash:"hash",provider:"same",voice:"cedar",max_toman:900,tariff_version:"v1",state:"audio_ready"});
});
test("no processing state returns to billable states",async()=>{
 const {store,writes}=fake("rendering");
 for(const to of ["queued","generating","offered","audio_ready"])assert.equal(
  await store.claim({...job,state:"rendering"},"rendering",to),false);
 assert.deepEqual(writes,[]);
});
test("delivery state requires a private message and file receipt",async()=>{
 const {store,writes}=fake("sending");
 assert.equal(await store.mark(job,"sending","delivered",null,{}),false);
 assert.equal(await store.mark(job,"sending","delivered",null,{messageId:123,fileId:"valid"}),true);
 assert.deepEqual(writes[0][0],{state:"delivered",private_message_id:123,telegram_file_id:"valid"});
});
