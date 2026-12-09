// Server-only. Audio has already been created under the approved quote and stored privately.
// A render/delivery failure must never return the job to a billable generation state.
const uid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sha=/^[a-f0-9]{64}$/;
const actor=/^[1-9][0-9]{0,15}$/;
const topics=new Set(["science","economy","sports","culture","general"]);
const silentTopics=new Set(["crisis","obituary","sensitive"]);
const fail=code=>{throw Error(code);};
const same=(a,b)=>a?.id===b?.id&&a?.actor===b?.actor&&a?.jobId===b?.jobId&&
 a?.sourceRevision===b?.sourceRevision&&a?.styleRevision===b?.styleRevision&&a?.sourceHash===b?.sourceHash;
const eligible=(p,j)=>p?.actor===j.actor&&p?.jobId===j.jobId&&p?.sourceRevision===j.sourceRevision&&
 p?.styleRevision===j.styleRevision&&p?.sourceHash===j.sourceHash&&p?.chatType==="private"&&
 p?.publicationState==="idle"&&p?.approved===true&&sha.test(p?.videoSha??"")&&Number.isFinite(p?.seconds)&&
 p.seconds>0&&p.seconds<=180.15&&Number.isSafeInteger(p.width)&&p.width>0&&p.width<=2160&&
 Number.isSafeInteger(p.height)&&p.height>0&&p.height<=3840&&
 typeof p.aspect==="string"&&/^\d{1,8}:\d{1,8}$/.test(p.aspect);
const validJob=j=>uid.test(j?.id??"")&&uid.test(j?.jobId??"")&&actor.test(j?.actor??"")&&sha.test(j?.sourceHash??"");
const musicPolicy=p=>p.musicEnabled===false||p.sensitive===true||silentTopics.has(p.topic)
 ? "muted" : topics.has(p.topic) ? p.topic : "general";
const sameVideo=(p,r)=>r?.videoSha===p.videoSha&&r?.width===p.width&&r?.height===p.height&&r?.aspect===p.aspect&&
 Number.isFinite(r?.seconds)&&Math.round(Math.abs(r.seconds-p.seconds)*1e6)<=120_000&&Number.isSafeInteger(r?.bytes)&&
 r.bytes>512&&r.bytes<=40*1024*1024&&sha.test(r?.sha256??"")&&typeof r?.assetId==="string"&&!!r.assetId;

export async function finishStoredDub({job,loadCurrent,claim,render,store,sendDocument,mark}){
 if(!validJob(job)||!["audio_ready","dub_ready"].includes(job.state))fail("dub_not_ready");
 const preview=await loadCurrent({actor:job.actor,jobId:job.jobId});
 if(!eligible(preview,job))fail("dub_source_changed");
 let output=job.output;
 if(job.state==="audio_ready"){
  if(typeof job.audioAsset!=="string"||!job.audioAsset)fail("dub_voice_missing");
  if(await claim(job,"audio_ready","rendering")!==true)fail("dub_render_already_claimed");
  try{
   const policy=musicPolicy(preview);
   const rendered=await render({jobId:job.id,sourceAsset:preview.sourceAsset,voiceAsset:job.audioAsset,
     topic:policy==="muted"?"general":policy,noMusic:policy==="muted",
     anchors:preview.anchors,seed:parseInt(job.id.replaceAll("-","").slice(0,8),16)});
   if(!sameVideo(preview,rendered))fail("dub_video_changed");
   output={...rendered,musicPolicy:policy};
   const saved=await store(job,output,"rendering","dub_ready");
   if(!same(saved,job)||saved.state!=="dub_ready")fail("dub_receipt_unverified");
   job=saved;
  }catch(e){
   await mark(job,"rendering","render_failed",e?.message==="dub_video_changed"?"dub_video_changed":"dub_render_stopped");
   fail("dub_render_stopped_no_new_generation");
  }
 }
 if(!sameVideo(preview,output))fail("dub_video_changed");
 const latest=await loadCurrent({actor:job.actor,jobId:job.jobId});
 if(!eligible(latest,job)||latest.videoSha!==preview.videoSha)fail("dub_source_changed");
 if(output.musicPolicy!==musicPolicy(latest))fail("dub_music_policy_changed");
 if(await claim(job,"dub_ready","sending")!==true)fail("dub_delivery_already_claimed");
 try{
  const receipt=await sendDocument({chatId:job.actor,assetId:output.assetId,sha256:output.sha256,
   caption:"پیش‌نمایش خصوصی دوبلهٔ فارسی. صدا با هوش مصنوعی تولید شده است. این ویدیو در کانال منتشر نشده.",
   format:"document"});
  if(receipt?.ok!==true||String(receipt?.result?.chat?.id)!==job.actor||receipt?.result?.chat?.type!=="private"||
    !Number.isSafeInteger(receipt?.result?.message_id)||typeof receipt?.result?.document?.file_id!=="string"||
    receipt?.result?.document?.file_size!==output.bytes)fail("dub_delivery_receipt_missing");
  const saved=await mark(job,"sending","delivered",null,{messageId:receipt.result.message_id,fileId:receipt.result.document.file_id});
  if(saved!==true)fail("dub_delivery_receipt_missing");
  return {state:"delivered"};
 }catch{
  await mark(job,"sending","send_unknown","dub_delivery_receipt_missing");
  fail("dub_delivery_unknown_no_retry");
 }
}
