import {readStudioVideoMetadata,guardStudioFrame,studioVideoMatchesReceipt} from "./studio_video_info.mjs";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {buildStudioSpeechPlan,getStudioDraft,toStudioNarration} from "./studio_bot_contract.mjs";
import {makeStudioPreview} from "./studio_bot_orchestrator.mjs";
import {ASYNC_STATES,driveStudioAsync,parseCachedStudioManifest} from "./studio_async_state.mjs";
import {MARD_MODEL,synthesizeApprovedFreeVoice} from "./radin-mard-provider.mjs";
const J=(b,n=200)=>Response.json(b,{status:n,headers:{"cache-control":"no-store"}});
const env=(k)=>Deno.env.get(k)||"";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const lockable=(x)=>x.match(/^[a-z0-9_]{1,90}$/)?.[0]||"studio_processing_failed";
const sha=async(s)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const toID=(s)=>[s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20,32)].join("-");
async function studioReadObject(bucket,path){
 const sep=path.lastIndexOf("/");
 const prefix=path.slice(0,sep),leaf=path.slice(sep+1);
 if(sep<1||!leaf)throw Error("studio_storage_read_unavailable");
 const found=await bucket.list(prefix,{search:leaf,limit:10});
 if(found.error||!Array.isArray(found.data))throw Error("studio_storage_read_unavailable");
 if(!found.data.some(entry=>entry.name===leaf&&entry.id))return null;
 const r=await bucket.download(path);
 if(!r.data||r.error)throw Error("studio_storage_read_unavailable");
 return r.data;
}
async function studioBlobMetadata(blob){
 const header=readStudioVideoMetadata(new Uint8Array(await blob.slice(0,1048576).arrayBuffer()));
 return header||readStudioVideoMetadata(new Uint8Array(await blob.arrayBuffer()));
}
const decoder=(s)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const legacyArtifact="final-brand-safe-v2.mp4";
const originalArtifact="final-original-bed-v1.mp4", bedName="original-bed.wav", bedBucket="radin-studio-original-beds";
const bedStates=["studio_bed_queued","studio_bed_waiting","studio_bed_verified"];
const originalAllowed=()=>env("RADIN_STUDIO_ORIGINAL_BED_ENABLED")==="1";
const audioBucket="radin-private-voice-pilots", videoBucket="instagram-imports";

Deno.serve(async req=>{
 const secret=env("TELEGRAM_WEBHOOK_SECRET"), service=env("SUPABASE_SERVICE_ROLE_KEY"), url=env("SUPABASE_URL");
 if(req.method!=="POST"||!secret||!service||req.headers.get("authorization")!=="Bearer "+service||
    req.headers.get("x-radin-telegram-secret")!==secret)return J({error:"unauthorized"},401);
 const key=env("RADIN_ELEVENLABS_TEST_API_KEY"), bot=env("BOT_TOKEN");
 const renderToken=env("RADIN_RENDER_TOKEN")||env("RADIN_RENDER_PILOT_TOKEN")||env("RENDER_PILOT_TOKEN")||env("RADIN_SUBTITLE_RENDER_TOKEN");
 const voiceId=env("RADIN_PRIVATE_DESIGNED_VOICE_ID")||"bxVBiHxj09PijwsG7yy8";
 const renderUrl="https://newsroom-c9x7.onrender.com/v1/studio-words";
 const asyncUrl="https://newsroom-c9x7.onrender.com/v1/studio-async";
 const bedUrl="https://radin-original-bed-canary-d10.onrender.com/v1/studio-bed";
 const bedToken=env("RADIN_ORIGINAL_BED_WORKER_TOKEN");
 const isolatedRenderUrl=new URL("/v1/studio-async",bedUrl).href;
 const text=await req.text();if(text.length>200)return J({error:"invalid_request"},400);
 let x;try{x=JSON.parse(text);}catch{return J({error:"invalid_request"},400);}
 const db=createClient(url,service,{auth:{persistSession:false}});
 const aud=db.storage.from(audioBucket);
 if(!key||!bot||renderToken.length<32||!/^[a-z0-9]{12,32}$/i.test(voiceId))return J({error:"studio_not_configured"},503);
 if(x.action==="readiness"){
  try{
   const r=await fetch(renderUrl,{method:"POST",headers:{authorization:"Bearer "+renderToken,"content-type":"application/octet-stream"},body:"",redirect:"error",signal:AbortSignal.timeout(12000)});
   return r.status===400?J({ready:true}):J({error:"studio_renderer_not_ready"},503);
  }catch{return J({error:"studio_renderer_not_ready"},503);}
 }
 if(x.action==="tick"){
  const pending=await db.from("bot_activity").select("details,actor").eq("event_type","radin_studio_private_result").in("details->>state",[...ASYNC_STATES,...bedStates]).order("created_at",{ascending:true}).limit(12);
  if(pending.error)return J({error:"studio_queue_unavailable"},503);
  const due=(pending.data||[]).filter(v=>uuid.test(String(v.details?.job_id))&&/^[0-9]{5,15}$/.test(String(v.actor))).slice(0,3);
  const run=Promise.allSettled(due.map(v=>fetch(url+"/functions/v1/radin-video-studio-private",{method:"POST",
   headers:{authorization:"Bearer "+service,"x-radin-telegram-secret":secret,"content-type":"application/json"},
   body:JSON.stringify({action:"resume",actor:String(v.actor),id:v.details.job_id,...(v.details?.music==="original"?{music:"original"}:{})}),redirect:"error",signal:AbortSignal.timeout(55000)})));
  EdgeRuntime.waitUntil(run);return J({ok:true,checked:due.length},202);
 }
 const actor=String(x.actor||""),id=String(x.id||"");
 if(x.music!==undefined&&x.music!=="original")return J({error:"invalid_request"},400);
 const wantsOriginal=x.music==="original";
 if(wantsOriginal&&(!originalAllowed()||bedToken.length<32||bedToken===renderToken))return J({error:"studio_original_bed_disabled"},503);
 const artifact=wantsOriginal?originalArtifact:legacyArtifact;
 const musicButton=(jobId)=>"ig:fa:"+(wantsOriginal?"dubo":"dub")+":"+jobId;
 if(!uuid.test(id)||!/^[0-9]{5,15}$/.test(actor)||!["offer","run","resume"].includes(x.action))return J({error:"invalid_request"},400);
 const verifiedActor=await db.from("video_persian_jobs").select("actor_id").eq("id",env("RADIN_STUDIO_OWNER_REFERENCE_JOB")||"b1523518-da33-4750-9232-6f58f6c2954c").maybeSingle();
 if(verifiedActor.error||String(verifiedActor.data?.actor_id||"")!==actor)return J({error:"studio_private_owner_only"},403);
 const load=async()=>{
  const j=await db.from("video_persian_jobs").select("id,actor_id,item_id,duration,state,source_path,source_kind,source_revision,style_revision,rendered_style_revision,translation,transcript,subtitle_edits").eq("id",id).eq("actor_id",actor).maybeSingle();
  if(j.error||!j.data)throw Error("studio_job_unavailable");
  const i=await db.from("news_items").select("id,telegram_chat_id,editorial_revision,publication_state,scheduled_at,published,review_status").eq("id",j.data.item_id).eq("telegram_chat_id",actor).maybeSingle();
  if(i.error||!i.data)throw Error("studio_job_unavailable");
  const d=getStudioDraft(j.data,i.data);
  const plan=buildStudioSpeechPlan(d.lines,j.data.transcript?.segments,j.data.subtitle_edits?.segments,Number(j.data.duration));
  return {job:j.data,item:i.data,d,plan};
 };
 let live,quote,base;
 try{
  live=await load();
  const pattern=JSON.stringify([voiceId,live.d.revision,live.d.style,live.job.source_path,live.d.text]);
  const revisionHash=await sha(pattern);
  quote=(await sha(JSON.stringify([secret,actor,id,revisionHash,...(wantsOriginal?["original-bed-v1"]:[])]))).slice(0,10);
  base="private-studio/"+actor+"/"+id+"/"+revisionHash.slice(0,24);
 }catch(e){return J({error:lockable(String(e?.message||""))},409);}
 const idFor=async(s)=>toID(await sha(base+"/"+s));
 const hasSavedAudio=async()=>{
  const result=await aud.list(base,{search:"voice.json",limit:5});
  if(result.error||!Array.isArray(result.data))throw Error("studio_storage_read_unavailable");
  return result.data.some(entry=>entry.name==="voice.json"&&entry.id);
 };
 const stateId=await idFor("result");
 const audit=async(state,data={})=>db.from("bot_activity").upsert({
   id:stateId,event_type:"radin_studio_private_result",actor,details:{state,job_id:id,checked_at:new Date().toISOString(),...(wantsOriginal?{music:"original"}:{}),...data},item_id:live.item.id
 },{onConflict:"id"});
 const getLock=async(s)=>{
  const response=await db.from("bot_activity").select("id").eq("id",await idFor(s)).maybeSingle();
  if(response.error)throw Error("studio_lock_lookup_failed");return !!response.data;
 };
 const getLockNow=async(s)=>{
  const r=await db.from("bot_activity").insert({id:await idFor(s),event_type:"radin_studio_private_claim",actor,details:{kind:s,job_id:id},item_id:live.item.id});
  return !r.error;
 };
 const modeId=await idFor("music-mode");
 const readMode=async()=>db.from("bot_activity").select("details").eq("id",modeId).maybeSingle();
 const mode=wantsOriginal?"original":"replacement";
 if(x.action==="offer"){
  const res=await db.from("bot_activity").select("details").eq("id",stateId).maybeSingle();
  if(res.error)return J({error:"studio_status_unavailable"},503);
  const selected=await readMode();
  if(selected.error)return J({error:"studio_status_unavailable"},503);
  if(selected.data&&selected.data.details?.music!==mode)return J({error:"studio_music_mode_locked"},409);
  let state=res.data?.details?.state||"ready";
  if(["studio_storage_read_unavailable","studio_renderer_not_ready","studio_source_unavailable"].includes(state)){
   try{const locked=await Promise.all(["synthesis","render","delivery"].map(getLock));if(!locked.some(Boolean))state="ready";}
   catch{return J({error:"studio_status_unavailable"},503);}
  }
  if(state==="studio_async_render_exhausted"){
   try{if(await getLock("synthesis")&&!await getLock("delivery"))state="studio_render_waiting";}
   catch{return J({error:"studio_status_unavailable"},503);}
  }
  let cachedAudio;try{cachedAudio=await hasSavedAudio();}catch{return J({error:"studio_storage_read_unavailable"},503);}
  let reviewLines=Array.isArray(res.data?.details?.review_lines)?res.data.details.review_lines:[];
  if(state.startsWith("studio_narration_review_required"))state="studio_narration_review_required";
  if(state==="ready"&&live.plan.issues.length&&!cachedAudio){
   state="studio_narration_review_required";
   reviewLines=[...new Set(live.plan.issues.flatMap(issue=>Array.from({length:issue.lastLine-issue.firstLine+1},(_,i)=>issue.firstLine+i)))];
  }else if(state==="ready"&&cachedAudio)state="studio_saved_audio_check";
  return J({text:live.d.text,characters:live.d.characters,duration:Number(live.job.duration),token:quote,state,
    ...(reviewLines.length?{review_lines:reviewLines}:{}),...(cachedAudio?{cached_audio:true}:{})});
 }
 const {job,item,d,plan}=live;
 const vid=db.storage.from(videoBucket), beds=db.storage.from(bedBucket);
 const bedPath=base+"/"+bedName;
 const bedReady=async()=>{
  const result=await beds.list(base,{search:bedName,limit:5});
  if(result.error)throw Error("studio_bed_storage_unavailable");
  const file=result.data?.find(i=>i.name===bedName&&i.id);
  if(file&&!(Number(file.metadata?.size)>=44&&Number(file.metadata?.size)<=12*1024*1024))throw Error("studio_bed_storage_unavailable");
  return !!file;
 };
 if(x.action==="resume"){
  const result=await db.from("bot_activity").select("details").eq("id",stateId).maybeSingle();
  if(result.error||!result.data||![...ASYNC_STATES,...bedStates].includes(result.data.details?.state)||result.data.details?.job_id!==id||
     (result.data.details?.music==="original")!==wantsOriginal)
   return J({ok:true,ignored:true});
  // Verify immutable binding using the same state id computed from current approved text, voice, and source.
  const cas=async(old,patch)=>{
   const details={...old,...patch,checked_at:new Date().toISOString()};
   const op=await db.from("bot_activity").update({details}).eq("id",stateId).eq("details",JSON.stringify(old)).select("id").maybeSingle();
   if(op.error)throw Error("studio_queue_write_failed");
   return op.data?details:null;
  };
  if(wantsOriginal&&bedStates.includes(result.data.details?.state)){
   const current=result.data.details;
   const bedWork=async()=>{
    try {
     const next=await bedReady();
     if(next){
      const recorded=await cas(current,{state:"studio_bed_verified",not_before:Date.now()+65000});
      if(!recorded)return;
      await fetch(url+"/functions/v1/radin-video-studio-private",{method:"POST",
        headers:{authorization:"Bearer "+service,"x-radin-telegram-secret":secret,"content-type":"application/json"},
        body:JSON.stringify({action:"run",actor,id,music:"original",token:quote}),redirect:"error",signal:AbortSignal.timeout(14000)});
      return;
     }
     if(Date.now()>Number(current.expires_at)){
      if(await cas(current,{state:"studio_original_bed_failed"})){
       await fetch("https://api.telegram.org/bot"+bot+"/sendMessage",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({chat_id:actor,text:"موسیقی اصلی جدا نشد. دوبله شروع نشد و موسیقی جایگزین استفاده نشد."}),signal:AbortSignal.timeout(8000),redirect:"error"}).catch(()=>{});
      }
      return;
     }
     const now=Date.now();
     if(now<Number(current.not_before||0))return;
     const [source,dest]=await Promise.all([vid.createSignedUrl(job.source_path,900),beds.createSignedUploadUrl(bedPath,{upsert:false})]);
     if(source.error||dest.error)throw Error("studio_bed_storage_unavailable");
     const recorded=await cas(current,{state:"studio_bed_waiting",not_before:now+520000});
     if(!recorded)return;
     const res=await fetch(bedUrl,{method:"POST",headers:{authorization:"Bearer "+bedToken,"content-type":"application/json"},
       body:JSON.stringify({video:source.data.signedUrl,destination:dest.data.signedUrl,key:base}),redirect:"error",signal:AbortSignal.timeout(18000)});
     // A definite busy refusal is safe to retry; an uncertain receipt is not dispatched again during the lease.
     if([400,401,403,404,503].includes(res.status)){
       const response=await res.json().catch(()=>({}));
       if(res.status!==503||response.error==="original_bed_unavailable"){
        if(await cas(recorded,{state:"studio_original_bed_failed"})){
         await fetch("https://api.telegram.org/bot"+bot+"/sendMessage",{method:"POST",headers:{"content-type":"application/json"},
          body:JSON.stringify({chat_id:actor,text:"سرویس جداسازی آماده نیست. دوبله یا موسیقی جایگزین اجرا نشد."}),signal:AbortSignal.timeout(8000),redirect:"error"}).catch(()=>{});
        }
       }else if(["busy","worker_unavailable"].includes(response.error)) await cas(recorded,{not_before:Date.now()+65000});
     }
    }catch{console.error("studio original bed staging failed");}
   };
   if(Date.now()>=Number(current.not_before||0)||current.state==="studio_bed_waiting")EdgeRuntime.waitUntil(bedWork());
   return J({accepted:true},202);
  }
  const existing=async()=>{
   const q=await vid.list(base,{search:artifact,limit:5});
   if(q.error)throw Error("studio_storage_read_unavailable");
   const value=q.data?.find(i=>i.name===artifact&&i.id);
   if(value&&!(Number(value.metadata?.size)>=32&&Number(value.metadata?.size)<=39*1024*1024))throw Error("studio_render_invalid");
   return value||null;
  };
  let output;
  const delivery=async()=>{
   if(await getLock("delivery"))return "delivery_locked";
   const sourceBlob=await studioReadObject(vid,job.source_path);
   const finalBlob=await studioReadObject(vid,base+"/"+artifact);
   if(!sourceBlob||sourceBlob.size>20*1024*1024||!finalBlob||finalBlob.size>39*1024*1024)throw Error("studio_video_link_unavailable");
   let geometry;
   try {
    geometry=guardStudioFrame(await studioBlobMetadata(sourceBlob),await studioBlobMetadata(finalBlob));
   }catch{
    const stopped=await cas(result.data.details,{state:"studio_output_frame_check_failed"});
    return stopped?"frame_check_failed":"changed";
   }
   const signed=await vid.createSignedUrl(base+"/"+artifact,600);
   if(signed.error||!signed.data?.signedUrl)throw Error("studio_video_link_unavailable");
   const reply_markup={inline_keyboard:[[{text:"🎬 تأیید دوبله و انتخاب کاور",callback_data:"ig:fa:dpub:"+id}]]};
   let payload,headers;
   const caption=wantsOriginal?"پیش‌نمایش خصوصی دوبله با موسیقی اصلی جداشده. منتشر نشده است.":"پیش‌نمایش خصوصی دوبلهٔ رادین؛ فقط برای بازبینی. منتشر نشده است.";
   if(Number(output.metadata?.size)<=19*1024*1024){
    payload=JSON.stringify({chat_id:actor,video:signed.data.signedUrl,supports_streaming:true,...geometry,caption,reply_markup});
    headers={"content-type":"application/json"};
   }else{
    const form=new FormData();form.set("chat_id",actor);form.set("video",finalBlob,"Radin-Studio-Preview.mp4");form.set("supports_streaming","true");form.set("caption",caption);form.set("reply_markup",JSON.stringify(reply_markup));
    for(const [key,value] of Object.entries(geometry))form.set(key,String(value));
    payload=form;
   }
   const current=await load();
   if(current.d.text!==d.text||current.d.revision!==d.revision||current.d.style!==d.style||current.job.source_path!==job.source_path)return 'changed';
   if(!await getLockNow("delivery"))return "delivery_locked";
   try{
    const res=await fetch("https://api.telegram.org/bot"+bot+"/sendVideo",{method:"POST",headers,body:payload,redirect:"error",signal:AbortSignal.timeout(38000)});
    const receipt=await res.json();
    if(!res.ok||!receipt.ok||receipt.result?.chat?.type!=="private"||String(receipt.result?.chat?.id)!==actor||
       !Number.isInteger(receipt.result?.message_id)||!receipt.result?.video?.file_id)throw Error("studio_delivery_unconfirmed");
    const matched=studioVideoMatchesReceipt(receipt.result.video,geometry);
    await audit(matched?"delivered":"studio_delivery_frame_unconfirmed",{telegram_message_id:receipt.result.message_id,telegram_file_id:receipt.result.video.file_id,source_revision:job.source_revision,style_revision:job.style_revision,watermark:"radin-2x-v1",placement:"approved-upper-right-v2",...geometry});
    return matched?"delivered":"delivery_frame_unconfirmed";
   }catch{await audit("studio_delivery_unconfirmed");return "delivery_unconfirmed";}
  };
  const dispatch=async(manifest)=>{
   const [video,output,parts]=await Promise.all([
    vid.createSignedUrl(job.source_path,900),
    vid.createSignedUploadUrl(base+"/"+artifact,{upsert:false}),
    Promise.all(Array.from({length:manifest.parts},(_,i)=>aud.createSignedUrl(base+"/voice-"+i+".json",900)))
   ]);
   if(video.error||output.error||parts.some(v=>v.error))throw Error("studio_signed_assets_unavailable");
   const narration=toStudioNarration(manifest.cues,plan,Number(job.duration));
   const meta={topic:String(result.data.details?.topic||"general"),groups:narration.groups,speech:narration.speech};
   const bed=wantsOriginal?await beds.createSignedUrl(bedPath,900):null;
   if(wantsOriginal&&(bed?.error||!bed?.data?.signedUrl))throw Error("studio_bed_storage_unavailable");
   const payload={video:video.data.signedUrl,destination:output.data.signedUrl,voice_parts:parts.map(z=>z.data.signedUrl),key:base,meta,...(bed?{original_bed:bed.data.signedUrl}:{})};
   const r=await fetch(wantsOriginal?isolatedRenderUrl:asyncUrl,{method:"POST",headers:{authorization:"Bearer "+(wantsOriginal?bedToken:renderToken),"content-type":"application/json"},body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(18000)});
   return r.status;
  };
  const work=async()=>{
   try{const outcome=await driveStudioAsync({row:result.data,ready:async()=>!!(output=await existing()),readManifest:async()=>{
     const f=await studioReadObject(aud,base+"/voice.json");if(!f)return null;
     const manifest=await parseCachedStudioManifest(f);
     const narration=toStudioNarration(manifest.cues,plan,Number(job.duration));
     if(manifest.alignmentMode==="speech-unit-v1"&&manifest.cues.length!==plan.units.length)throw Error("studio_audio_manifest");
     if(manifest.alignmentMode==="line-v0"&&manifest.cues.length!==plan.sourceLineCount)throw Error("studio_audio_manifest");
     return {...manifest,validatedNarration:narration};},cas,hasSynthesis:()=>getLock("synthesis"),sendOnce:delivery,dispatch});
    if(['exhausted','rejected','missing_audio','no_synthesis','delivery_unconfirmed','frame_check_failed','delivery_frame_unconfirmed'].includes(outcome)){
     const review=outcome==='studio_narration_review_required';
     const text=review?'زمان صدای ذخیره‌شده در جمله‌های '+(result.data.details?.review_lines||[]).join('، ')+' با مکث تا جملهٔ بعد جور نیست. دوبلهٔ تازه ساخته نشد؛ همان خط‌ها را کوتاه و بازبینی کن.':outcome==='frame_check_failed'?'ابعاد فایل دوبله با ورودی تأیید نشد؛ برای جلوگیری از نمایش اشتباه آن را نفرستادم. صدای ذخیره‌شده دوباره ساخته نمی‌شود.':outcome==='delivery_frame_unconfirmed'?'ویدیو ارسال شد اما تلگرام ابعاد و زمان را دقیق تأیید نکرد. ارسال دوباره خودکار نیست.':outcome==='delivery_unconfirmed'?'ارسال نسخهٔ دوبله نامشخص است؛ برای جلوگیری از ارسال دوباره، خودکار تکرار نمی‌شود.':'ساخت نسخهٔ دوبله پس از پیگیری خودکار کامل نشد. نریشن ذخیره‌شده دوباره ساخته نمی‌شود.';
     const rows=review?[[{text:'✏️ بازبینی متن دوبله',callback_data:'ig:ss:open:'+id}],[{text:'وضعیت دوبله',callback_data:musicButton(id)}]]:[[{text:'وضعیت دوبله',callback_data:musicButton(id)}]];
     await fetch('https://api.telegram.org/bot'+bot+'/sendMessage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:actor,text,reply_markup:{inline_keyboard:rows}}),signal:AbortSignal.timeout(8000),redirect:'error'}).catch(()=>{});
    }}
   catch(e){
    const raw=String(e?.message||""),unitMatch=raw.match(/^studio_narration_review_required_(\d+(?:_\d+)*)$/);
    if(unitMatch){
     const bounds=unitMatch[1].split("_").map(Number),lines=[];
     for(let i=0;i<bounds.length;i+=2){const first=bounds[i],last=bounds[i+1]||first;for(let n=first;n<=last&&n-first<70;n++)lines.push(n);}
     try{await audit("studio_narration_review_required",{review_lines:lines});}catch{}
     await fetch("https://api.telegram.org/bot"+bot+"/sendMessage",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({chat_id:actor,text:"صدای ذخیره‌شده در جمله‌های "+lines.join("، ")+" در بازهٔ اصلی جا نمی‌شود. دوبلهٔ تازه ساخته نشد؛ همان خط‌ها را کوتاه و بازبینی کن.",reply_markup:{inline_keyboard:[[{text:"✏️ بازبینی متن دوبله",callback_data:"ig:ss:open:"+id}],[{text:"🔄 وضعیت دوبله",callback_data:musicButton(id)}]]}}),
      signal:AbortSignal.timeout(8000),redirect:"error"}).catch(()=>{});
    }
    console.error("studio queue: "+lockable(raw));
   }
  };
  EdgeRuntime.waitUntil(work());return J({accepted:true},202);
 }
 if(x.token!==quote)return J({error:"studio_approval_changed"},409);
 const selected=await readMode();
 if(selected.error)return J({error:"studio_status_unavailable"},503);
 if(selected.data&&selected.data.details?.music!==mode)return J({error:"studio_music_mode_locked"},409);
 if(x.action==="run"){
  let cachedAudio;try{cachedAudio=await hasSavedAudio();}catch{return J({error:"studio_storage_read_unavailable"},503);}
  if(live.plan.issues.length&&!cachedAudio){
   const reviewLines=[...new Set(live.plan.issues.flatMap(issue=>Array.from({length:issue.lastLine-issue.firstLine+1},(_,i)=>issue.firstLine+i)))];
   return J({error:"studio_narration_review_required",review_lines:reviewLines},409);
  }
 }
 if(!selected.data){
  if(wantsOriginal&&(await getLock("synthesis")||await getLock("render")||await getLock("delivery")))return J({error:"studio_music_mode_locked"},409);
  const claim=await db.from("bot_activity").insert({id:modeId,event_type:"radin_studio_private_claim",actor,details:{kind:"music-mode",job_id:id,music:mode},item_id:item.id});
  if(claim.error){
   const current=await readMode();
   if(current.error||current.data?.details?.music!==mode)return J({error:"studio_music_mode_locked"},409);
  }
 }
 const lastResult=await db.from("bot_activity").select("details").eq("id",stateId).maybeSingle();
 if(lastResult.error)return J({error:"studio_status_unavailable"},503);
 if(wantsOriginal&&!await bedReady()){
  const phase=lastResult.data?.details?.state;
  if(phase==="studio_original_bed_failed")return J({error:"studio_original_bed_failed"},409);
  if(!bedStates.includes(phase)&&!ASYNC_STATES.includes(phase)){
   const init=await audit("studio_bed_queued",{expires_at:Date.now()+600000,not_before:0});
   if(init.error)return J({error:"studio_queue_write_failed"},503);
  }
  return J({accepted:true,state:"studio_bed_queued"},202);
 }
 if(lastResult.data?.details?.state==="studio_async_render_exhausted"){
   if(!await getLock("synthesis")||await getLock("delivery")||!await studioReadObject(aud,base+"/voice.json"))return J({error:"studio_audio_incomplete"},409);
   const detail={...lastResult.data.details,state:"studio_async_queued",checked_at:new Date().toISOString(),attempts:0,not_before:0,expires_at:Date.now()+600000};
   const restarted=await db.from("bot_activity").update({details:detail}).eq("id",stateId).eq("details",JSON.stringify(lastResult.data.details)).select("id").maybeSingle();
   if(restarted.error||!restarted.data)return J({error:"studio_status_unavailable"},503);
   return J({accepted:true},202);
 }
 const get=studioReadObject;
 const put=async(bucket,path,data,type)=>
    !(await bucket.upload(path,data,{upsert:false,contentType:type})).error;
 const notify=async(message,extra={})=>fetch("https://api.telegram.org/bot"+bot+"/sendMessage",{
   method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:actor,text:message,...extra}),signal:AbortSignal.timeout(12000),redirect:"error"
 });
 const category=String(job.translation?.headline_fa||"")+" "+String(job.translation?.caption_fa||"")+" "+d.text;
 const topic=/درگذشت|فوت|تسلیت|حمله|کشته|حادثه|جنگ|خودکشی|قربانی/u.test(category)?"sensitive":
   /سهام|تورم|بازار|اقتصاد/u.test(category)?"economy":/مسابقه|گلزنی|فوتبال|ورزش/u.test(category)?"sports":
   /علم|فناوری|هوش مصنوعی|اینترنت|احراز هویت|رایانه/u.test(category)?"science":"general";
 const approved={text:d.text,revision:d.revision,style:d.style,maxCharacters:1000,voiceId,free:true,private:true,topic};
 const pilot=async()=>{
  try{
   if(await getLock("delivery"))return;
   const queued=await db.from("bot_activity").select("details").eq("id",stateId).maybeSingle();
   if(queued.error||ASYNC_STATES.includes(queued.data?.details?.state))return;
   const result=await makeStudioPreview({
    job,item,approved,voiceId,
    readSource:async()=>{
     const f=await get(vid,job.source_path);if(!f||f.size>20*1024*1024)throw Error("studio_source_unavailable");return new Uint8Array(await f.arrayBuffer());
    },
    receipts:{
     wasDelivered:async()=>false,
     getAudio:async()=>{
      const f=await get(aud,base+"/voice.json");if(!f)return null;
      const manifest=JSON.parse(await f.text());
      if(!Number.isInteger(manifest.parts)||manifest.parts<1||manifest.parts>6)throw Error("studio_audio_manifest");
      const chunks=[];for(let i=0;i<manifest.parts;i++){const f=await get(aud,base+"/voice-"+i+".json");if(!f)throw Error("studio_audio_incomplete");chunks.push(JSON.parse(await f.text()).data);}
      return {audio:decoder(chunks.join("")),cues:manifest.cues,alignmentMode:manifest.alignmentMode};
     },
     saveAudio:async(_,v)=>{
      const b=v.audioBase64;const parts=Math.ceil(b.length/600000);
      if(parts<1||parts>6)return false;
      for(let i=0;i<parts;i++)if(!await put(aud,base+"/voice-"+i+".json",new Blob([JSON.stringify({data:b.slice(i*600000,(i+1)*600000)})],{type:"application/json"}),"application/json"))return false;
      return put(aud,base+"/voice.json",new Blob([JSON.stringify({parts,cues:v.cues,alignmentMode:v.alignmentMode||"line-v0"})],{type:"application/json"}),"application/json");
     },
     getVideo:async()=>{const f=await get(vid,base+"/"+artifact);return f?new Uint8Array(await f.arrayBuffer()):null;},
     saveVideo:async(_,v)=>put(vid,base+"/"+artifact,new Blob([v],{type:"video/mp4"}),"video/mp4"),
     claimSynthesis:async()=>{const now=await load();if(now.d.text!==d.text||now.d.revision!==d.revision||now.d.style!==d.style)return false;
       if(await getLockNow("synthesis")){await audit("synthesizing");return true;}return false;},
     claimRender:async()=>{const r=await getLockNow("render");if(r)await audit("rendering");return r;},
     finishRender:async()=>{await db.from("bot_activity").delete().eq("id",await idFor("render")).eq("actor",actor).eq("event_type","radin_studio_private_claim");},
     claimDelivery:async()=>{const now=await load();if(now.d.text!==d.text||now.d.revision!==d.revision||now.d.style!==d.style)return false;return getLockNow("delivery");},
     saveDelivery:async(_,receipt)=>!(await audit("delivered",{telegram_message_id:receipt.messageId})).error
    },
    generate:async q=>{
     let saved;
     await synthesizeApprovedFreeVoice({config:{enabled:true,mode:"private_free_pilot",maxCharacters:1000,voiceId},apiKey:key,
      approval:{state:"queued",private:true,voice:voiceId,model:MARD_MODEL,approvedText:q.text,kind:"free_preview",maxToman:0,approvedCharacters:1000},
      lines:q.lines,claim:async()=>true,save:async(_,result)=>{saved=result;return true;}});
     return {audio:decoder(saved.audioBase64),audioBase64:saved.audioBase64,cues:saved.cues,alignmentMode:q.alignmentMode};
    },
    render:async()=>{
     const a=await audit("studio_async_queued",{topic,attempts:0,expires_at:Date.now()+600000});
     if(a.error)throw Error("studio_queue_write_failed");
     throw Error("studio_async_enqueued");
    },
    send:async b=>{
     const f=new FormData();f.set("chat_id",actor);f.set("document",new Blob([b],{type:"video/mp4"}),"Radin-Studio-Preview.mp4");
     f.set("caption","پیش‌نمایش خصوصی دوبلهٔ رادین؛ فقط برای بازبینی. منتشر نشده است.");
     const res=await fetch("https://api.telegram.org/bot"+bot+"/sendDocument",{method:"POST",body:f,signal:AbortSignal.timeout(40000),redirect:"error"});
     const x=await res.json();return {confirmed:res.ok&&x.ok&&x.result?.chat?.type==="private"&&String(x.result.chat.id)===actor&&Number.isInteger(x.result.message_id),messageId:x.result?.message_id};
    }});
   return result;
  }catch(e){
   const raw=String(e?.message||"");
   const code=lockable(raw);
   if(["studio_synthesis_unconfirmed","studio_render_already_pending","studio_delivery_unconfirmed","studio_async_enqueued"].includes(code))return;
   const unitMatch=raw.match(/^studio_narration_review_required_(\d+(?:_\d+)*)$/);
   let reviewLines=Array.isArray(e?.reviewLines)?e.reviewLines:null;
   if(!reviewLines&&unitMatch){
    const bounds=unitMatch[1].split("_").map(Number);reviewLines=[];
    for(let i=0;i<bounds.length;i+=2){const first=bounds[i],last=bounds[i+1]||first;for(let n=first;n<=last&&n-first<70;n++)reviewLines.push(n);}
   }
   const review=code==="studio_narration_review_required"||Boolean(unitMatch);
   await audit(review?"studio_narration_review_required":code,review?{review_lines:reviewLines||[]}:{});
   const resumable=code==="studio_render_waiting"||code==="studio_renderer_not_ready";
   const message=review?"زمان پیش‌بینی‌شدهٔ جمله‌های "+(reviewLines||[]).join("، ")+" در بازهٔ اصلی جا نمی‌شود. صدای تازه نساختم؛ همین خط‌ها را بازبینی و کوتاه کن.":code==="free_voice_plan_or_quota_blocked"?"سهمیهٔ رایگان این درخواست کافی نبود؛ دوباره درخواست ندادم.":resumable?"رندر آماده نشد. از «وضعیت دوبله» مرحلهٔ بعد را ببینید؛ صدای ذخیره‌شده دوباره ساخته نمی‌شود.":"پیش‌نمایش دوبله آماده نشد. تولید خودکار تکرار نمی‌شود.";
   const rows=review?[[{text:"✏️ بازبینی متن دوبله",callback_data:"ig:ss:open:"+id}],[{text:"🔄 وضعیت دوبله",callback_data:musicButton(id)}]]:[[{text:"🔄 وضعیت دوبله",callback_data:musicButton(id)}]];
   await notify(message,{reply_markup:{inline_keyboard:rows}}).catch(()=>{});
  }
 };
 EdgeRuntime.waitUntil(pilot());return J({accepted:true},202);
});
