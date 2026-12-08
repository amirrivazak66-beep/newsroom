// Server-side only. This module never selects a provider or triggers publication.
const ID=/^[a-z0-9][a-z0-9._-]{0,62}$/i;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined;
const fail=code=>{throw Error(code);};
const id=x=>typeof x==="string"&&ID.test(x);
const actorId=x=>typeof x==="string"&&/^[1-9][0-9]{0,15}$/.test(x);
async function digest(v){
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(v)));
 return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function sourceIdentity(preview,actor){
 if(!preview||!actorId(actor)||preview.actor!==actor||!UUID.test(preview.jobId??"")||
    preview.chatType!=="private"||preview.state!=="review"||preview.publicationState!=="idle"||
    !Number.isSafeInteger(preview.sourceRevision)||preview.sourceRevision<0||
    !Number.isSafeInteger(preview.styleRevision)||preview.styleRevision<0||
    preview.renderedStyleRevision!==preview.styleRevision||!Array.isArray(preview.lines)||
    preview.lines.length<1||preview.lines.length>160)
   fail("narration_preview_not_current");
 let last=0;
 const cues=preview.lines.map(line=>{
   if(!line||typeof line.text!=="string"||!line.text.trim()||line.text.length>480||
      !Number.isSafeInteger(line.startMs)||!Number.isSafeInteger(line.endMs)||
      line.startMs<last||line.endMs<=line.startMs||line.endMs>180000)
     fail("narration_preview_cues_invalid");
   last=line.endMs;
   return [line.startMs,line.endMs,line.text];
 });
 const characters=cues.reduce((n,c)=>n+Array.from(c[2]).length,0);
 if(characters>4800)fail("narration_preview_cues_invalid");
 return {actor,jobId:preview.jobId,sourceRevision:preview.sourceRevision,styleRevision:preview.styleRevision,
         sourceHash:await digest(cues),characters};
}
export function availableNarrationServices(registry={}){
 return Object.entries(registry).filter(([key,s])=>
   id(key)&&s?.ready===true&&typeof s.label==="string"&&typeof s.quote==="function"&&
   typeof s.synthesize==="function"&&Array.isArray(s.voices)&&s.voices.some(id))
   .map(([key,s])=>({id:key,label:s.label,voices:s.voices.filter(id).map(v=>({id:v,label:own(s.voiceLabels??{},v)??v}))}));
}
function service(registry,provider,voice){
 if(!id(provider)||!id(voice))fail("narration_user_selection_required");
 const s=own(registry,provider);
 if(!availableNarrationServices(registry).some(p=>p.id===provider&&p.voices.some(v=>v.id===voice)))
   fail("narration_selected_service_unavailable");
 return s;
}
export async function makeNarrationQuote({actor,preview,provider,voice,registry={},persist,now=Date.now()}){
 const s=service(registry,provider,voice);
 const identity=await sourceIdentity(preview,actor);
 if(typeof persist!=="function"||!Number.isSafeInteger(now)||now<0)fail("narration_quote_store_required");
 // A quote adapter only reads tariff data. It never requests speech.
 const rate=await s.quote({characters:identity.characters,voice});
 if(!rate||!Number.isSafeInteger(rate.maxToman)||rate.maxToman<0||!id(rate.tariffVersion)||
    !Number.isSafeInteger(rate.validUntil)||rate.validUntil<=now)fail("narration_toman_quote_required");
 const quote=Object.freeze({...identity,id:crypto.randomUUID(),provider,voice,maxToman:rate.maxToman,
   tariffVersion:rate.tariffVersion,expiresAt:Math.min(now+15*60*1000,rate.validUntil),state:"offered"});
 if(await persist(quote)!==true)fail("narration_quote_store_failed");
 return quote;
}
export async function confirmNarrationQuote({actor,quoteId,confirmed,openQuote,readPreview,claim,registry={},now=Date.now()}){
 if(confirmed!==true||!actorId(actor)||!UUID.test(quoteId??""))fail("narration_explicit_confirmation_required");
 if([openQuote,readPreview,claim].some(fn=>typeof fn!=="function"))fail("narration_quote_store_required");
 const q=await openQuote({id:quoteId,actor});
 if(!q||q.id!==quoteId||q.actor!==actor||q.state!=="offered"||
    !Number.isSafeInteger(q.expiresAt)||now>=q.expiresAt)fail("narration_unconfirmed_or_expired");
 const s=service(registry,q.provider,q.voice);
 const live=await sourceIdentity(await readPreview({actor,jobId:q.jobId}),actor);
 for(const key of ["jobId","sourceRevision","styleRevision","sourceHash","characters"])
   if(live[key]!==q[key])fail("narration_preview_changed_requote");
 const rate=await s.quote({characters:q.characters,voice:q.voice});
 if(!rate||rate.tariffVersion!==q.tariffVersion||rate.maxToman!==q.maxToman||rate.validUntil<=now)
   fail("narration_price_changed_requote");
 // This persistence operation must atomically change offered -> queued on the
 // exact owner, id, expiry, provider, voice, hash, tariff and price. No speech here.
 if(await claim(Object.freeze({...q,now}))!==true)fail("narration_already_confirmed_or_changed");
 return Object.freeze({id:q.id,state:"queued",provider:q.provider,voice:q.voice,maxToman:q.maxToman});
}
export async function runSelectedNarration({job,registry={},readPreview,claimGeneration,saveAudio,stop}){
 if(!job||job.state!=="queued"||![readPreview,claimGeneration,saveAudio,stop].every(f=>typeof f==="function"))
   fail("narration_job_not_queued");
 const s=service(registry,job.provider,job.voice);
 const preview=await readPreview({actor:job.actor,jobId:job.jobId});
 const identity=await sourceIdentity(preview,job.actor);
 for(const key of ["jobId","sourceRevision","styleRevision","sourceHash","characters"])
   if(identity[key]!==job[key])fail("narration_preview_changed_requote");
 const rate=await s.quote({characters:job.characters,voice:job.voice});
 if(!rate||rate.tariffVersion!==job.tariffVersion||rate.maxToman!==job.maxToman||
    !Number.isSafeInteger(rate.validUntil)||rate.validUntil<=Date.now())
   fail("narration_price_changed_requote");
 // The durable claim is one-shot. A provider timeout is never followed by a fallback or retry.
 if(await claimGeneration(job)!==true)fail("narration_generation_already_claimed");
 try{
   const audio=await s.synthesize({voice:job.voice,lines:preview.lines,maxToman:job.maxToman,
                                   tariffVersion:job.tariffVersion,requestId:job.id});
   if(!audio||!(audio.bytes instanceof Uint8Array)||audio.bytes.length<44||
      audio.bytes.length>16*1024*1024||audio.mime!=="audio/wav")fail("narration_invalid_audio");
   if(await saveAudio({job,audio})!==true)fail("narration_audio_store_uncertain");
   return {id:job.id,state:"audio_ready"};
 }catch{
   await stop({job,reason:"narration_generation_stopped_no_retry"});
   fail("narration_generation_stopped_no_retry");
 }
}
