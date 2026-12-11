import {buildStudioSpeechPlan,getStudioDraft,studioPacket,toStudioNarration} from "./studio_bot_contract.mjs";

// A delivery receipt is independent of audio and output storage. The caller must implement
// compare-and-set locks durably. A failed render may be resumed from cached audio only.
export async function makeStudioPreview({
  job,item,approved,voiceId,readSource,receipts,generate,render,send
}){
  const d=getStudioDraft(job,item);
  const plan=buildStudioSpeechPlan(d.lines,job.transcript?.segments,job.subtitle_edits?.segments,Number(job.duration));
  if(!approved||approved.text!==d.text||approved.revision!==d.revision||approved.style!==d.style||
    approved.voiceId!==voiceId||approved.free!==true||approved.private!==true||
    !Number.isInteger(approved.maxCharacters)||approved.maxCharacters<d.characters)
    throw Error("studio_approval_changed");
  if(await receipts.wasDelivered(approved))return {state:"already_delivered"};
  const source=await readSource();
  // Check input container before authorization is consumed.
  if(!(source instanceof Uint8Array)||source.length<32||source.length>20*1024*1024||
     String.fromCharCode(...source.subarray(4,8))!=="ftyp")throw Error("studio_source_invalid");
  let output=await receipts.getVideo(approved);
  if(!output){
    let voice=await receipts.getAudio(approved);
    if(!voice){
      if(plan.issues.length){
        const error=Error("studio_narration_review_required");
        error.reviewLines=plan.issues.flatMap(issue=>Array.from({length:issue.lastLine-issue.firstLine+1},(_,i)=>issue.firstLine+i));
        throw error;
      }
      if(await receipts.claimSynthesis(approved)!==true)throw Error("studio_synthesis_unconfirmed");
      const narrationLines=plan.units.map(unit=>unit.text);
      const narrationText=narrationLines.join("\n");
      voice=await generate({...d,lines:narrationLines,text:narrationText,characters:Array.from(narrationText).length,
        alignmentMode:"speech-unit-v1"});
      if(await receipts.saveAudio(approved,voice)!==true)throw Error("studio_audio_save_unconfirmed");
    }
    const narration=toStudioNarration(voice.cues,plan,Number(job.duration));
    const packet=studioPacket(source,voice.audio,narration.groups,approved.topic,narration.speech);
    if(await receipts.claimRender(approved)!==true)throw Error("studio_render_already_pending");
    try{
      output=await render(packet);
      if(!(output instanceof Uint8Array)||output.length<32||output.length>39*1024*1024||
         String.fromCharCode(...output.subarray(4,8))!=="ftyp")throw Error("studio_render_invalid");
      if(await receipts.saveVideo(approved,output)!==true)throw Error("studio_video_save_unconfirmed");
    }finally{
      await receipts.finishRender(approved);
    }
  }
  if(await receipts.claimDelivery(approved)!==true)throw Error("studio_delivery_unconfirmed");
  const receipt=await send(output);
  if(receipt?.confirmed!==true)throw Error("studio_delivery_unconfirmed");
  if(await receipts.saveDelivery(approved,receipt)!==true)throw Error("studio_delivery_receipt_unconfirmed");
  return {state:"delivered"};
}
