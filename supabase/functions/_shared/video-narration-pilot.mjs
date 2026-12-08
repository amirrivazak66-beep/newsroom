import {subtitleEditedContent,subtitleStyledPath} from './subtitle-style.mjs';
import {planPersianNarration,narrationPlanHash,verifyNarrationConsent,synthesizeApprovedPersianBlock,composeTimedNarrationWav} from './video-persian-narration.mjs';

/** Explicitly take the still-current, already-rendered subtitle preview as input.
 * The surrounding bot must do a fresh owner-scoped read on every run.
 */
export async function planFromSubtitlePreview({job,item,actor,voice}){
 if(!job||!item||job.item_id!==item.id||String(actor)!==String(job.actor_id)||
    String(actor)!==String(item.telegram_chat_id)||item.published||item.scheduled_at||
    item.review_status==='rejected'||!['idle',null,undefined].includes(item.publication_state)||
    job.state!=='review'||job.source_revision!==item.editorial_revision||
    !Number.isInteger(job.style_revision)||job.style_revision!==job.rendered_style_revision||
    !/^[a-f0-9-]{36}$/u.test(job.id)||job.output_path!==subtitleStyledPath(job))
   throw Error('narration_subtitle_preview_needs_review');
 const {segments,lines}=subtitleEditedContent(job);
 const plan=planPersianNarration({segments,lines,duration:job.duration,voice});
 const hash=await narrationPlanHash(plan,job.style_revision);
 return Object.freeze({plan,planHash:hash,styleRevision:job.style_revision,sourceRevision:job.source_revision,videoPath:job.output_path});
}

/** One bounded visit: reuse stored WAV data, or buy at most one explicitly
 * reserved block. Uncertain provider or storage outcomes are never reissued.
 * All persistence and ownership enforcement are injected and mandatory.
 */
export async function runNarrationPilotStep({source,consent,loadBlock,claimBlock,saveBlock,recordOutcome,services}){
 const {plan,planHash,styleRevision,sourceRevision}=source;
 await verifyNarrationConsent(plan,styleRevision,consent);
 if(consent.sourceRevision!==sourceRevision)throw Error('narration_consent_required');
 if([loadBlock,claimBlock,saveBlock,recordOutcome].some(x=>typeof x!=='function'))throw Error('narration_persistence_required');
 const clips=[];
 for(let index=0;index<plan.blocks.length;index++){
   const prior=await loadBlock({planHash,index});
   if(prior?.state==='ready'){
     if(!(prior.bytes instanceof Uint8Array)||prior.planHash!==planHash||prior.index!==index)throw Error('narration_receipt_invalid');
     clips.push(prior.bytes);continue;
   }
   if(prior&&prior.state!=='unstarted')throw Error('narration_pending_or_unknown');
   // The adapter must make this an atomic claim among multiple workers and reserve the disclosed cost.
   const claim=await claimBlock({planHash,index,characters:Array.from(plan.blocks[index].text).length});
   if(claim?.state!=='reserved'||claim.planHash!==planHash||claim.index!==index)throw Error('narration_budget_reservation_required');
   try{
     const bytes=await synthesizeApprovedPersianBlock({plan,revision:styleRevision,consent,index,claim,region:services.region,key:services.key,fetcher:services.fetcher});
     const saved=await saveBlock({claim,planHash,index,bytes});
     if(saved!==true)throw Error('narration_storage_uncertain');
     return {state:'block_ready',index};
   }catch(e){
     const reason=typeof e?.message==='string'&&/^narration_[a-z0-9_]+$/.test(e.message)?e.message:'narration_provider_unknown_no_retry';
     await recordOutcome({claim,planHash,index,state:'stopped',reason});
     throw Error(reason);
   }
 }
 return {state:'audio_ready', wav:composeTimedNarrationWav(plan,clips)};
}
