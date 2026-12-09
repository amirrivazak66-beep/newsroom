/** A single bounded step per wake. Claims, receipts and artifacts live outside the process. */
export async function stepLongStudio({plan,approval,io}){
 if(approval?.mode!=="private_free_preview"||approval.revision!==await io.currentRevision()||
    approval.textFingerprint!==await io.planFingerprint(plan)||approval.maxCharacters<plan.totalCharacters)
   return {state:"needs_approval"};
 const parts=await io.readParts(); // A bounded ordered read, including indices and stage.
 if(parts.length!==plan.parts.length||parts.some((p,i)=>p.index!==i))
   throw Error("studio_long_receipt_shape");
 const next=parts.find(p=>p.state!=="rendered");
 if(!next){
   if(await io.getFinal())return {state:"ready"};
   if(!await io.claimJoin())return {state:"joining"};
   try{
     const final=await io.joinOrdered(parts.map(p=>p.video));
     if(!await io.saveFinal(final))throw Error("studio_long_unconfirmed_output");
     return {state:"ready"};
   }catch(e){await io.releaseJoin();throw e;}
 }
 const p=plan.parts[next.index];
 if(next.state==="voice_claimed")return {state:"voice_outcome_unknown",index:p.index};
 if(next.state==="render_claimed")return {state:"rendering",index:p.index};
 if(next.state==="pending"&&p.needsSpeech){
   if(!await io.claimVoice(p.index,p.characters))return {state:"waiting_or_quota",index:p.index};
   // Don't release a paid/free-credit claim after ambiguous generation, decoding or persistence.
   const audio=await io.makeVoice(p.text);
   if(!await io.saveVoice(p.index,audio))throw Error("studio_long_voice_unconfirmed");
   return {state:"audio_saved",index:p.index};
 }
 if(next.state!=="voice_saved"&&!(next.state==="pending"&&!p.needsSpeech))
    throw Error("studio_long_invalid_stage");
 const preRenderState=next.state, audio=preRenderState==="voice_saved"?next.audio:null;
 if(!await io.claimRender(p.index,preRenderState))return {state:"rendering",index:p.index};
 try{
   const video=await io.renderPart(p,audio);
   if(!await io.saveVideo(p.index,video))throw Error("studio_long_render_unconfirmed");
   return {state:"part_saved",index:p.index};
 }catch(e){await io.releaseRender(p.index,preRenderState);throw e;}
}
