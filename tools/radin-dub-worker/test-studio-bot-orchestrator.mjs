import assert from "node:assert/strict";
import { test } from "node:test";
import {makeStudioPreview} from "./studio_bot_orchestrator.mjs";
const video=new Uint8Array(80);video.set(new TextEncoder().encode("ftyp"),4);
function fixture(){
 const state={synthesis:0,renders:0,sends:0};
 const args={
  job:{state:"review",source_path:"ig/5/source.mp4",source_revision:1,style_revision:2,rendered_style_revision:2,actor_id:5,duration:49,translation:{lines_fa:["حالت هواپیما روشنه"]},transcript:{segments:[{start:1,end:3}]}},
  item:{editorial_revision:1,publication_state:"idle",telegram_chat_id:"5"},
  approved:{text:"حالت هواپیما روشنه",revision:1,style:2,voiceId:"fixture",free:true,private:true,maxCharacters:700,topic:"science"},
  voiceId:"fixture",readSource:async()=>video,
  receipts:{wasDelivered:async()=>!!state.delivered,getVideo:async()=>state.video,getAudio:async()=>state.audio,
    claimSynthesis:async()=>!state.synthesisClaim++,saveAudio:async(_,x)=>Boolean(state.audio=x),
    claimRender:async()=>!state.renderBusy++,finishRender:async()=>{state.renderBusy=0},
    saveVideo:async(_,x)=>Boolean(state.video=x),claimDelivery:async()=>!state.deliveryClaim++,
    saveDelivery:async()=>Boolean(state.delivered=true)},
  generate:async()=>{state.synthesis++;return {audio:new Uint8Array(1200),cues:[{startMs:0,endMs:600,words:[{text:"حالت",startMs:0,endMs:200},{text:"هواپیما",startMs:200,endMs:400},{text:"روشنه",startMs:400,endMs:600}]}]};},
  render:async()=>{state.renders++;return video},send:async()=>{state.sends++;return {confirmed:true}}
 };
 state.synthesisClaim=state.renderBusy=state.deliveryClaim=0;
 return {args,state};
}
test("a draft makes and delivers only one private video",async()=>{
 const {args,state}=fixture();
 assert.equal((await makeStudioPreview(args)).state,"delivered");
 assert.equal((await makeStudioPreview(args)).state,"already_delivered");
 assert.deepEqual([state.synthesis,state.renders,state.sends],[1,1,1]);
});
test("render recovery uses stored audio, not another synthesis",async()=>{
 const {args,state}=fixture(), render=args.render;
 args.render=async()=>{throw Error("render_busy");};
 await assert.rejects(makeStudioPreview(args),/render_busy/);
 args.render=render;
 assert.equal((await makeStudioPreview(args)).state,"delivered");
 assert.equal(state.synthesis,1);
});
test("a corrected private render can reuse the saved voice once",async()=>{
 const {args,state}=fixture();
 await makeStudioPreview(args);
 state.video=undefined;state.delivered=false;state.deliveryClaim=0;state.renderBusy=0;
 assert.equal((await makeStudioPreview(args)).state,"delivered");
 assert.deepEqual([state.synthesis,state.renders,state.sends],[1,2,2]);
});
test("uncertain send does not send twice or synthesize again",async()=>{
 const {args,state}=fixture();
 args.send=async()=>{state.sends++;throw Error("delivery_network");};
 await assert.rejects(makeStudioPreview(args),/delivery_network/);
 await assert.rejects(makeStudioPreview(args),/delivery_unconfirmed/);
 assert.deepEqual([state.synthesis,state.renders,state.sends],[1,1,1]);
});
test("changed subtitle draft never spends credits",async()=>{
 const {args,state}=fixture();args.approved.text="اشتباه";
 await assert.rejects(makeStudioPreview(args),/approval_changed/);
 assert.equal(state.synthesis,0);
});
