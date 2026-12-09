import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {getStudioDraft} from "./studio_bot_contract.mjs";
import {makeStudioPreview} from "./studio_bot_orchestrator.mjs";
import {MARD_MODEL,synthesizeApprovedFreeVoice} from "./radin-mard-provider.mjs";
const J=(b,n=200)=>Response.json(b,{status:n,headers:{"cache-control":"no-store"}});
const env=(k)=>Deno.env.get(k)||"";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const lockable=(x)=>x.match(/^[a-z0-9_]{1,90}$/)?.[0]||"studio_processing_failed";
const sha=async(s)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const toID=(s)=>[s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20,32)].join("-");
const decoder=(s)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const audioBucket="radin-private-voice-pilots", videoBucket="instagram-imports";

Deno.serve(async req=>{
 const secret=env("TELEGRAM_WEBHOOK_SECRET"), service=env("SUPABASE_SERVICE_ROLE_KEY"), url=env("SUPABASE_URL");
 if(req.method!=="POST"||!secret||!service||req.headers.get("authorization")!=="Bearer "+service||
    req.headers.get("x-radin-telegram-secret")!==secret)return J({error:"unauthorized"},401);
 const key=env("RADIN_ELEVENLABS_TEST_API_KEY"), bot=env("BOT_TOKEN");
 const renderToken=env("RADIN_RENDER_TOKEN")||env("RADIN_RENDER_PILOT_TOKEN")||env("RENDER_PILOT_TOKEN")||env("RADIN_SUBTITLE_RENDER_TOKEN");
 const voiceId=env("RADIN_PRIVATE_DESIGNED_VOICE_ID")||"__PILOT_VOICE__";
 const renderUrl="https://newsroom-c9x7.onrender.com/v1/studio-words";
 const text=await req.text();if(text.length>200)return J({error:"invalid_request"},400);
 let x;try{x=JSON.parse(text);}catch{return J({error:"invalid_request"},400);}
 const db=createClient(url,service,{auth:{persistSession:false}});
 if(!key||!bot||renderToken.length<32||!/^[a-z0-9]{12,32}$/i.test(voiceId))return J({error:"studio_not_configured"},503);
 if(x.action==="readiness"){
  try{
   const r=await fetch(renderUrl,{method:"POST",headers:{authorization:"Bearer "+renderToken,"content-type":"application/octet-stream"},body:"",redirect:"error",signal:AbortSignal.timeout(12000)});
   return r.status===400?J({ready:true}):J({error:"studio_renderer_not_ready"},503);
  }catch{return J({error:"studio_renderer_not_ready"},503);}
 }
 const actor=String(x.actor||""),id=String(x.id||"");
 if(!uuid.test(id)||!/^[0-9]{5,15}$/.test(actor)||!["offer","run"].includes(x.action))return J({error:"invalid_request"},400);
 const verifiedActor=await db.from("video_persian_jobs").select("actor_id").eq("id",env("RADIN_STUDIO_OWNER_REFERENCE_JOB")||"__PILOT_REFERENCE_JOB__").maybeSingle();
 if(verifiedActor.error||String(verifiedActor.data?.actor_id||"")!==actor)return J({error:"studio_private_owner_only"},403);
 const load=async()=>{
  const j=await db.from("video_persian_jobs").select("id,actor_id,item_id,duration,state,source_path,source_kind,source_revision,style_revision,rendered_style_revision,translation,subtitle_edits").eq("id",id).eq("actor_id",actor).maybeSingle();
  if(j.error||!j.data)throw Error("studio_job_unavailable");
  const i=await db.from("news_items").select("id,telegram_chat_id,editorial_revision,publication_state,scheduled_at,published,review_status").eq("id",j.data.item_id).eq("telegram_chat_id",actor).maybeSingle();
  if(i.error||!i.data)throw Error("studio_job_unavailable");
  return {job:j.data,item:i.data,d:getStudioDraft(j.data,i.data)};
 };
 let live,quote,base;
 try{
  live=await load();
  const pattern=JSON.stringify([voiceId,live.d.revision,live.d.style,live.job.source_path,live.d.text]);
  const revisionHash=await sha(pattern);
  quote=(await sha(JSON.stringify([secret,actor,id,revisionHash]))).slice(0,10);
  base="private-studio/"+actor+"/"+id+"/"+revisionHash.slice(0,24);
 }catch(e){return J({error:lockable(String(e?.message||""))},409);}
 const idFor=async(s)=>toID(await sha(base+"/"+s));
 const stateId=await idFor("result");
 const audit=async(state,data={})=>db.from("bot_activity").upsert({
   id:stateId,event_type:"radin_studio_private_result",actor,details:{state,...data},item_id:live.item.id
 },{onConflict:"id"});
 const getLock=async(s)=>{
  const response=await db.from("bot_activity").select("id").eq("id",await idFor(s)).maybeSingle();
  if(response.error)throw Error("studio_lock_lookup_failed");return !!response.data;
 };
 const getLockNow=async(s)=>{
  const r=await db.from("bot_activity").insert({id:await idFor(s),event_type:"radin_studio_private_claim",actor,details:{kind:s},item_id:live.item.id});
  return !r.error;
 };
 if(x.action==="offer"){
  const res=await db.from("bot_activity").select("details").eq("id",stateId).maybeSingle();
  if(res.error)return J({error:"studio_status_unavailable"},503);
  return J({text:live.d.text,characters:live.d.characters,duration:Number(live.job.duration),token:quote,state:res.data?.details?.state||"ready"});
 }
 if(x.token!==quote)return J({error:"studio_approval_changed"},409);
 const {job,item,d}=live;
 const aud=db.storage.from(audioBucket), vid=db.storage.from(videoBucket);
 const get=async(bucket,path)=>{
   const r=await bucket.download(path);
   if(r.data)return r.data;
   const code=String(r.error?.statusCode||r.error?.status||"");
   if(code==="404"||/not found/i.test(r.error?.message||""))return null;
   throw Error("studio_storage_read_unavailable");
 };
 const put=async(bucket,path,data,type)=>
    !(await bucket.upload(path,data,{upsert:false,contentType:type})).error;
 const notify=async(message,extra={})=>fetch("https://api.telegram.org/bot"+bot+"/sendMessage",{
   method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:actor,text:message,...extra}),signal:AbortSignal.timeout(12000),redirect:"error"
 });
 const category=String(job.translation?.headline_fa||"")+" "+String(job.translation?.caption_fa||"")+" "+d.text;
 const topic=/درگذشت|فوت|تسلیت|حمله|کشته|حادثه|جنگ|خودکشی|قربانی/u.test(category)?"sensitive":
   /سهام|تورم|بازار|اقتصاد/u.test(category)?"economy":/مسابقه|گلزنی|فوتبال|ورزش/u.test(category)?"sports":
   /علم|فناوری|هوش مصنوعی|اینترنت|احراز هویت|رایانه/u.test(category)?"science":"general";
 const approved={text:d.text,revision:d.revision,style:d.style,maxCharacters:900,voiceId,free:true,private:true,topic};
 const pilot=async()=>{
  try{
   if(await getLock("delivery"))return;
   const result=await makeStudioPreview({
    job,item,approved,voiceId,
    readSource:async()=>{
     const pre=await fetch(renderUrl,{method:"POST",headers:{authorization:"Bearer "+renderToken,"content-type":"application/octet-stream"},body:"",signal:AbortSignal.timeout(15000),redirect:"error"});
     if(pre.status!==400)throw Error("studio_renderer_not_ready");
     const f=await get(vid,job.source_path);if(!f||f.size>20*1024*1024)throw Error("studio_source_unavailable");return new Uint8Array(await f.arrayBuffer());
    },
    receipts:{
     wasDelivered:async()=>false,
     getAudio:async()=>{
      const f=await get(aud,base+"/voice.json");if(!f)return null;
      const manifest=JSON.parse(await f.text());
      if(!Number.isInteger(manifest.parts)||manifest.parts<1||manifest.parts>6)throw Error("studio_audio_manifest");
      const chunks=[];for(let i=0;i<manifest.parts;i++){const f=await get(aud,base+"/voice-"+i+".json");if(!f)throw Error("studio_audio_incomplete");chunks.push(JSON.parse(await f.text()).data);}
      return {audio:decoder(chunks.join("")),cues:manifest.cues};
     },
     saveAudio:async(_,v)=>{
      const b=v.audioBase64;const parts=Math.ceil(b.length/600000);
      if(parts<1||parts>6)return false;
      for(let i=0;i<parts;i++)if(!await put(aud,base+"/voice-"+i+".json",new Blob([JSON.stringify({data:b.slice(i*600000,(i+1)*600000)})],{type:"application/json"}),"application/json"))return false;
      return put(aud,base+"/voice.json",new Blob([JSON.stringify({parts,cues:v.cues})],{type:"application/json"}),"application/json");
     },
     getVideo:async()=>{const f=await get(vid,base+"/final.mp4");return f?new Uint8Array(await f.arrayBuffer()):null;},
     saveVideo:async(_,v)=>put(vid,base+"/final.mp4",new Blob([v],{type:"video/mp4"}),"video/mp4"),
     claimSynthesis:async()=>{const now=await load();if(now.d.text!==d.text||now.d.revision!==d.revision||now.d.style!==d.style)return false;
       if(await getLockNow("synthesis")){await audit("synthesizing");return true;}return false;},
     claimRender:async()=>{const r=await getLockNow("render");if(r)await audit("rendering");return r;},
     finishRender:async()=>{await db.from("bot_activity").delete().eq("id",await idFor("render")).eq("actor",actor).eq("event_type","radin_studio_private_claim");},
     claimDelivery:async()=>{const now=await load();if(now.d.text!==d.text||now.d.revision!==d.revision||now.d.style!==d.style)return false;return getLockNow("delivery");},
     saveDelivery:async(_,receipt)=>!(await audit("delivered",{telegram_message_id:receipt.messageId})).error
    },
    generate:async q=>{
     let saved;
     await synthesizeApprovedFreeVoice({config:{enabled:true,mode:"private_free_pilot",maxCharacters:900,voiceId},apiKey:key,
      approval:{state:"queued",private:true,voice:voiceId,model:MARD_MODEL,approvedText:q.text,kind:"free_preview",maxToman:0,approvedCharacters:900},
      lines:q.lines,claim:async()=>true,save:async(_,result)=>{saved=result;return true;}});
     return {audio:decoder(saved.audioBase64),audioBase64:saved.audioBase64,cues:saved.cues};
    },
    render:async packet=>{
     const r=await fetch(renderUrl,{method:"POST",headers:{authorization:"Bearer "+renderToken,"content-type":"application/octet-stream","content-length":String(packet.size)},body:packet,redirect:"error",signal:AbortSignal.timeout(115000)});
     if(!r.ok||!r.headers.get("content-type")?.startsWith("video/mp4"))throw Error("studio_render_waiting");
     const n=Number(r.headers.get("content-length"));if(!Number.isSafeInteger(n)||n<32||n>39*1024*1024)throw Error("studio_render_invalid");
     const b=new Uint8Array(await r.arrayBuffer());if(b.length!==n)throw Error("studio_render_invalid");return b;
    },
    send:async b=>{
     const f=new FormData();f.set("chat_id",actor);f.set("document",new Blob([b],{type:"video/mp4"}),"Radin-Studio-Preview.mp4");
     f.set("caption","پیش‌نمایش خصوصی دوبلهٔ رادین؛ فقط برای بازبینی. منتشر نشده است.");
     const res=await fetch("https://api.telegram.org/bot"+bot+"/sendDocument",{method:"POST",body:f,signal:AbortSignal.timeout(40000),redirect:"error"});
     const x=await res.json();return {confirmed:res.ok&&x.ok&&x.result?.chat?.type==="private"&&String(x.result.chat.id)===actor&&Number.isInteger(x.result.message_id),messageId:x.result?.message_id};
    }});
   return result;
  }catch(e){
   const code=lockable(String(e?.message||""));
   if(["studio_synthesis_unconfirmed","studio_render_already_pending","studio_delivery_unconfirmed"].includes(code))return;
   await audit(code);
   const resumable=code==="studio_render_waiting"||code==="studio_renderer_not_ready";
   const message=code==="free_voice_plan_or_quota_blocked"?"سهمیهٔ رایگان این درخواست کافی نبود؛ دوباره درخواست ندادم.":resumable?"رندر آماده نشد. از «وضعیت دوبله» مرحلهٔ بعد را ببینید؛ صدای ذخیره‌شده دوباره ساخته نمی‌شود.":"پیش‌نمایش دوبله آماده نشد. تولید خودکار تکرار نمی‌شود.";
   await notify(message,{reply_markup:{inline_keyboard:[[{text:"🔄 وضعیت دوبله",callback_data:"ig:fa:dub:"+id}]]}}).catch(()=>{});
  }
 };
 EdgeRuntime.waitUntil(pilot());return J({accepted:true},202);
});
