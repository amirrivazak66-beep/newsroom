// Private service-role adapter. Never instantiate with a browser or untrusted session.
const table="radin_narration_requests";
const match=q=>({id:q.id,actor:q.actor,job_id:q.jobId,source_revision:q.sourceRevision,
 style_revision:q.styleRevision,source_hash:q.sourceHash,characters:q.characters,provider:q.provider,
 voice:q.voice,max_toman:q.maxToman,tariff_version:q.tariffVersion});
const hydrate=q=>({id:q.id,actor:q.actor,jobId:q.job_id,sourceRevision:q.source_revision,
 styleRevision:q.style_revision,sourceHash:q.source_hash,characters:q.characters,provider:q.provider,
 voice:q.voice,maxToman:Number(q.max_toman),tariffVersion:q.tariff_version,
 expiresAt:Date.parse(q.expires_at),state:q.state});
const iso=ms=>new Date(ms).toISOString();
const changed=r=>!r.error&&Array.isArray(r.data)&&r.data.length===1;
export function narrationStore(db,{stashWav}={}){
 const row=()=>db.from(table);
 return {
   async persist(q){const r=await row().insert({...match(q),expires_at:iso(q.expiresAt),state:"offered"});return !r.error;},
   async openQuote({id,actor}){
     const r=await row().select("*").match({id,actor,state:"offered"}).maybeSingle();
     return !r.error&&r.data?hydrate(r.data):null;
   },
   async claim(q){
     return changed(await row().update({state:"queued"}).match({...match(q),state:"offered",expires_at:iso(q.expiresAt)})
       .gt("expires_at",iso(q.now)).select("id"));
   },
   async queued(){
     const r=await row().select("*").eq("state","queued").order("created_at").limit(1).maybeSingle();
     if(r.error)throw Error("narration_queue_unavailable");return r.data?hydrate(r.data):null;
   },
   async claimGeneration(q){
     return changed(await row().update({state:"generating"}).match({...match(q),state:"queued"}).select("id"));
   },
   async saveAudio({job,audio}){
     if(typeof stashWav!=="function")return false;
     const path="narration/"+job.id+"/original.wav";
     if(await stashWav({path,bytes:audio.bytes,mime:"audio/wav",upsert:false})!==true)return false;
     return changed(await row().update({state:"audio_ready",audio_path:path}).match({...match(job),state:"generating"}).select("id"));
   },
   async stop({job,reason}){
     return changed(await row().update({state:"stopped",failure_reason:String(reason).slice(0,100)})
       .match({...match(job),state:"generating"}).select("id"));
   },
 };
}
