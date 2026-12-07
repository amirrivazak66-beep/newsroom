// Service role only. Every write is bound to the exact approved job, revision, owner and prior state.
const TABLE="radin_narration_requests";
const transitions={
 audio_ready:new Set(["rendering"]),
 rendering:new Set(["dub_ready","render_failed"]),
 dub_ready:new Set(["sending"]),
 sending:new Set(["delivered","send_unknown"])
};
const match=j=>({id:j.id,actor:j.actor,job_id:j.jobId,source_revision:j.sourceRevision,
 style_revision:j.styleRevision,source_hash:j.sourceHash,provider:j.provider,voice:j.voice,
 max_toman:j.maxToman,tariff_version:j.tariffVersion});
const allowed=(a,b)=>Object.hasOwn(transitions,a)&&transitions[a].has(b);
export function createDubStore(db){
 async function apply(job,from,to,patch={}){
  if(!allowed(from,to)||job.state!==from)return false;
  const r=await db.from(TABLE).update({state:to,...patch}).match({...match(job),state:from}).select("id");
  return !r.error&&Array.isArray(r.data)&&r.data.length===1;
 }
 return {
  claim:(job,from,to)=>apply(job,from,to),
  async store(job,output,from,to){
   if(from!=="rendering"||to!=="dub_ready")return null;
   // The caller tracks the state transition; the database is the final authority.
   if(!await apply({...job,state:from},from,to,{dub_output:output}))return null;
   return {...job,state:to,output};
  },
  async mark(job,from,to,reason,receipt){
   if(!["render_failed","send_unknown","delivered"].includes(to))return false;
   if(to==="delivered"&&(!Number.isSafeInteger(receipt?.messageId)||receipt.messageId<=0||
      typeof receipt?.fileId!=="string"||!receipt.fileId))return false;
   const patch=to==="delivered"?{private_message_id:receipt.messageId,telegram_file_id:receipt.fileId}
    :{failure_reason:String(reason??"").slice(0,100)};
   return apply({...job,state:from},from,to,patch);
  }
 };
}
