// Bundle into the poster Edge Function. Only authenticated private owner callbacks can use it.
const radinImagePilot = (() => {
 const model="gpt-image-2.5-sunburst",estimate=.04,reserveUsd=.10,quoteMinutes=8;
 const err=(e)=>/^[a-z0-9_]+$/u.test(e?.message??"")?e.message:"image_pilot_unavailable";
 const bytesOf=(u)=>Uint8Array.from(atob(u.split(",")[1]),c=>c.charCodeAt(0));
 const sha=async(b)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
 const cost=(u)=>{
  const t=u?.input_tokens_details?.text_tokens, i=u?.input_tokens_details?.image_tokens, o=u?.output_tokens;
  if(![t,i,o].every(x=>Number.isSafeInteger(x)&&x>=0)||o===0)return null;
  return (t*5+i*8+o*30)/1000000;
 };
 function frame(data,story,logo){
  const h=story?1920:1350, y=story?316:144, height=story?1260:1040,footer=story?1618:1246;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="'+h+'" viewBox="0 0 1080 '+h+'"><rect width="1080" height="'+h+'" fill="#faf5ea"/><rect x="20" y="20" width="1040" height="'+(h-40)+'" rx="28" fill="none" stroke="#dac9b3" stroke-width="2"/><image href="'+logo+'" x="850" y="'+(story?204:37)+'" width="155" height="103" preserveAspectRatio="xMidYMid meet"/><image href="'+data+'" x="41" y="'+y+'" width="998" height="'+height+'" preserveAspectRatio="xMidYMid meet"/><rect x="52" y="'+footer+'" width="976" height="53" rx="18" fill="#162842"/><text x="298" y="'+(footer+35)+'" text-anchor="middle" fill="#ffffff" font-size="24" font-family="Vazirmatn">@RadinNews</text><text x="777" y="'+(footer+35)+'" text-anchor="middle" fill="#ffffff" font-size="24" font-family="Vazirmatn">khabarradin.ir</text></svg>';
 }
 const run=async ({db,body,apiKey,botToken})=>{
  if(!apiKey||!botToken)throw Error("image_not_configured");
  if(body.action==="ai_art_revise_quote"){
   const direction=String(body.direction??"").trim();
   if(!direction||direction.length>800||!Number.isSafeInteger(body.event)||body.event<1)throw Error("image_direction_invalid");
   const status=await db.rpc("instagram_production_action",{p_actor:body.actor,p_action:"status",p_id:body.id,p_count:1,p_owner:true});
   const parent=status.data?.job,pilot=parent?.provider_receipt?.radin_image_pilot;
   if(status.error||status.data?.error||!parent||String(parent.actor_id)!==String(body.actor)||parent.state!=="ready"||
     parent.provider_receipt?.manual_artwork?.approved_in!=="telegram_owner_image_consent"||!/^[a-f0-9]{64}$/u.test(pilot?.model_asset_sha256??""))throw Error("image_revision_source_unavailable");
   const key=await sha(new TextEncoder().encode([body.actor,parent.id,body.event].join(":")));
   const id=key.slice(0,8)+"-"+key.slice(8,12)+"-4"+key.slice(13,16)+"-8"+key.slice(17,20)+"-"+key.slice(20,32);
   const redesign={parent_id:parent.id,digest:pilot.model_asset_sha256,direction};
   const row={id,actor_id:parent.actor_id,item_id:parent.item_id,source_revision:parent.source_revision,input_snapshot:parent.input_snapshot,output_count:1,
     cap_usd:parent.cap_usd,fx_toman:parent.fx_toman,state:"review",copy:parent.copy,provider_receipt:{redesign}};
   const inserted=await db.from("instagram_poster_jobs").insert(row);
   if(inserted.error)throw Error(String(inserted.error.code)==="23505"?"image_revision_already_received":"image_revision_unavailable");
   return {...await run({db,body:{actor:body.actor,id,action:"ai_art_quote"},apiKey,botToken}),id};
  }
  async function current(allowDelivery=false){
   const status=await db.rpc("instagram_production_action",{p_actor:body.actor,p_action:"status",p_id:body.id,p_count:1,p_owner:true});
   const j=status.data?.job;
   if(status.error||status.data?.error||!j||String(j.actor_id)!==String(body.actor))throw Error(status.data?.error??"image_job_unavailable");
   const prepared=allowDelivery&&j.provider_receipt?.radin_image_pilot?.phase==="prepared"&&j.provider_receipt?.manual_artwork?.delivery_origin==="prompt_image_pilot"&&
      (j.state==="review"||(j.state==="failed"&&j.render_phase==="preparing"));
   if((j.state!=="review"&&!prepared)||j.output_count!==1||!j.copy?.persian_localization?.slideText?.[0]||
      j.input_snapshot?.media?.length!==1||j.input_snapshot.media[0]?.type!=="photo"||(j.provider_receipt?.manual_artwork&&!prepared))throw Error("image_pilot_single_review_only");
   const q=await db.from("news_items").select("id,published,publication_state,scheduled_at,editorial_revision,telegram_chat_id").eq("id",j.item_id).maybeSingle();
   if(q.error||!q.data||q.data.published!==false||q.data.scheduled_at||q.data.publication_state!=="idle"||
      q.data.editorial_revision!==j.source_revision||String(q.data.telegram_chat_id)!==String(body.actor))throw Error("source_changed");
   return j;
  }
  // RPC timestamps can use +00:00 where JS uses Z; the write still uses an exact DB timestamp CAS.
  function sameImageCheckpoint(job,expectedTimestamp,expectedDigest,expectedRevision){
   const instant=Date.parse(expectedTimestamp), receipt=job.provider_receipt?.radin_image_pilot;
   return Number.isFinite(instant)&&Date.parse(job.updated_at)===instant&&job.source_revision===expectedRevision&&
     receipt?.phase==="raster_pending"&&receipt.quote?.digest===expectedDigest;
  }
  const j=await current(true), before=j.provider_receipt??{}, previous=before.radin_image_pilot;
  if(previous?.phase==="prepared"&&before.manual_artwork?.delivery_origin==="prompt_image_pilot"){
   const digest=previous.quoteDigest;
   if(!/^[a-f0-9]{64}$/u.test(digest??""))throw Error("saved_image_invalid");
   if(body.action==="ai_art_quote")return {resume:{token:digest.slice(0,12)},publication:false};
   if(!/^[a-f0-9]{12}$/u.test(body.token??"")||!digest.startsWith(body.token))throw Error("image_consent_required");
   let target=j;
   if(j.state==="failed"){
    const reset=await db.from("instagram_poster_jobs").update({state:"review",render_phase:null,error_code:null,updated_at:new Date().toISOString()})
      .eq("id",j.id).eq("actor_id",j.actor_id).eq("state","failed").eq("render_phase","preparing").eq("updated_at",j.updated_at).select("*").maybeSingle();
    if(reset.error||!reset.data)throw Error("image_preview_stage_uncertain");
    target=reset.data;
   }
   await deliverApprovedArtwork({db,job:target,botToken});
   return {delivered:true,story_ready:!!before.manual_artwork.instagram_story,publication:false};
  }
  async function inputBytes(){
   const edit=before.redesign;
   if(!edit)return (await compositionImages(db,j,[])).map(bytesOf);
   if(!/^[a-f0-9-]{36}$/u.test(edit.parent_id??"")||!/^[a-f0-9]{64}$/u.test(edit.digest??""))throw Error("image_revision_source_unavailable");
   const asset=await db.storage.from("instagram-imports").download("ig/"+j.actor_id+"/"+edit.parent_id+"/design-"+edit.digest+".png");
   if(asset.error||!asset.data||asset.data.size>5000000)throw Error("image_revision_source_unavailable");
   const png=new Uint8Array(await asset.data.arrayBuffer());
   if(await sha(png)!==edit.digest)throw Error("saved_image_invalid");
   return [png];
  }
  const resumable=previous?.phase==="raster_pending"&&/^[a-f0-9]{64}$/u.test(previous?.model_asset_sha256??"")&&/^[a-f0-9]{64}$/u.test(previous?.quote?.digest??"");
  if(previous?.phase==="running"||previous?.phase==="unknown"||(previous?.phase==="raster_pending"&&!resumable))throw Error("image_no_retry_pending");
  if(resumable&&body.action==="ai_art_quote")return {resume:{token:previous.quote.digest.slice(0,12)},publication:false};
  if(body.action==="ai_art_quote"){
   const sourceBytes=await inputBytes();
   const f=await db.from("ai_cost_settings").select("fx_toman").eq("id",true).maybeSingle(), fx=Number(f.data?.fx_toman);
   if(f.error||!Number.isSafeInteger(fx)||fx<1)throw Error("image_exchange_unavailable");
   const quote=await makeOpenAiArtworkQuote({jobId:j.id,actor:j.actor_id,sourceRevision:j.source_revision,
      prompt:before.redesign?.direction??"",translated:j.copy.persian_localization.slideText[0],sourceBytes,topic:j.copy.posters?.[0]?.kicker,headline:j.copy.posters?.[0]?.headline,
      model,estimatedUsd:estimate,maximumAuthorizedUsd:reserveUsd,fxToman:fx,expiresAt:new Date(Date.now()+quoteMinutes*60000).toISOString()});
   const staged=await db.from("instagram_poster_jobs").update({provider_receipt:{...before,radin_image_pilot:{phase:"quote",quote}},expires_at:new Date(Math.max(Date.parse(j.expires_at),Date.now()+quoteMinutes*60000)).toISOString(),updated_at:new Date().toISOString()}).eq("id",j.id).eq("actor_id",j.actor_id).eq("state","review").eq("updated_at",j.updated_at).select("id").maybeSingle();
   if(staged.error||!staged.data)throw Error("image_quote_changed");
   return {quote:{token:quote.digest.slice(0,12),estimatedToman:quote.estimatedToman,authorizedToman:quote.authorizedToman},publication:false};
  }
  const quote=previous?.quote;
  if((previous?.phase!=="quote"&&!resumable)||!quote||!(/^[a-f0-9]{12}$/u.test(body.token??""))||!quote.digest.startsWith(body.token))throw Error("image_consent_required");
  let reservation=null, latestUpdated=j.updated_at, modelContacted=false, rendered=false, savedAsset={};
  async function savePhase(phase,detail={}){
   const u=new Date(Math.max(Date.now(),Date.parse(latestUpdated)+1)).toISOString();
   const st=await db.from("instagram_poster_jobs").update({provider_receipt:{...before,radin_image_pilot:{phase,quote,...detail}},updated_at:u}).eq("id",j.id).eq("actor_id",j.actor_id).eq("state","review").eq("updated_at",latestUpdated).select("id").maybeSingle();
   if(st.error||!st.data)return false;
   latestUpdated=u;return true;
  }
  const assetPath=digest=>"ig/"+j.actor_id+"/"+j.id+"/design-"+digest+".png";
  async function finishSaved(png,digest,incurred){
   const fonts0=await loadProductionStoryFonts(),image="data:image/png;base64,"+posterBase64(png);
   const logo="data:image/png;base64,"+RADIN_INFOGRAPHIC_LOGO_BASE64;
   const output=(story)=>new Resvg(frame(image,story,logo),{font:{fontBuffers:fonts0,defaultFontFamily:"Vazirmatn",loadSystemFonts:false}}).render().asPng();
   const p=output(false);
   if(p.length>3750000)throw Error("image_preview_too_large_no_retry");
   const ph=await sha(p),caption=stripEditorialPromo(j.copy.caption).slice(0,880).trim();
   let story=null;
   try{
    const s=output(true);
    if(s.length<=3750000)story={approved:true,source_revision:j.source_revision,poster_sha256:ph,sha256:await sha(s),png_base64:posterBase64(s)};
   }catch{/* The poster remains deliverable when only Story fails. */}
   const nowJob=await current();
   if(!sameImageCheckpoint(nowJob,latestUpdated,quote.digest,j.source_revision))throw Error("source_changed");
   const receipt={...nowJob.provider_receipt,radin_image_pilot:{phase:"prepared",quoteDigest:quote.digest,cost_usd:incurred,model_asset_sha256:digest},
    manual_artwork:{approved:true,delivery_origin:"prompt_image_pilot",sha256:ph,png_base64:posterBase64(p),telegram_caption:caption,...(story?{instagram_story:story}:{telegram_only:true})}};
   const u=new Date(Math.max(Date.now(),Date.parse(latestUpdated)+1)).toISOString();const stage=await db.from("instagram_poster_jobs").update({copy:{...j.copy,caption},provider_receipt:receipt,updated_at:u,expires_at:new Date(Date.now()+15*60000).toISOString()}).eq("id",j.id).eq("state","review").eq("updated_at",latestUpdated).select("*").maybeSingle();
   if(stage.error||!stage.data)throw Error("image_preview_stage_uncertain");
   await deliverApprovedArtwork({db,job:stage.data,botToken});
   return {delivered:true,story_ready:!!story,publication:false};
  }
  if(resumable){
   const digest=previous.model_asset_sha256;
   const asset=await db.storage.from("instagram-imports").download(assetPath(digest));
   if(asset.error||!asset.data||asset.data.size>5250000)throw Error("saved_image_unavailable");
   const png=new Uint8Array(await asset.data.arrayBuffer());
   if(await sha(png)!==digest)throw Error("saved_image_invalid");
   return await finishSaved(png,digest,previous.cost_usd??null);
  }
  const sourceBytes=await inputBytes();
  try{
   const result=await runConfirmedOpenAiArtwork({quote,sourceBytes,confirmation:{actor:body.actor,approved:true,quoteDigest:quote.digest},apiKey,
    claim:async(q)=>{
      if(q.sourceRevision!==j.source_revision||q.reserveUsd!==reserveUsd||!await savePhase("running"))return false;
      const r=await db.rpc("reserve_ai_budget",{p_item:j.item_id,p_kind:"image",p_provider:"openai"});
      if(r.error||!r.data?.allowed||!r.data.id){
       await savePhase("budget_refused",{code:r.data?.reason??"image_budget_unavailable"});
       throw Error(r.data?.reason??"image_budget_unavailable");
      }
      reservation=r.data.id;
      if(Number(r.data.estimate_usd)!==reserveUsd){await db.rpc("finish_ai_budget",{p_id:reservation,p_state:"failed"});reservation=null;await savePhase("budget_refused");throw Error("image_budget_quote_changed");}
      return true;
    },
    request:(url,opt)=>{modelContacted=true;return fetch(url,opt);}
   });
   rendered=true;
   const incurred=cost(result.usage);
   if(reservation){
    if(incurred===null){await db.rpc("finish_ai_budget",{p_id:reservation,p_state:"unknown"});}
    else{
     const booked=await db.from("ai_usage_events").insert({item_id:j.item_id,provider:"openai",model,task:"poster_artwork_edit",status:"succeeded",cost_known:true,estimated_cost_usd:incurred,rate_snapshot:{input_text_per_million:5,input_image_per_million:8,output_image_per_million:30,estimate,internal_reservation:reserveUsd},raw_usage:{...result.usage,_radin_budget_id:reservation,poster_job_id:j.id}});
     if(booked.error){await db.rpc("finish_ai_budget",{p_id:reservation,p_state:"unknown"});}
    }
    reservation=null;
   }
   const asset=await db.storage.from("instagram-imports").upload(assetPath(result.digest),result.png,{contentType:"image/png",upsert:false});
   if(!asset.error||String(asset.error.statusCode)==="409")savedAsset={model_asset_sha256:result.digest,cost_usd:incurred};
   if(!await savePhase("raster_pending",savedAsset))throw Error("image_render_receipt_uncertain");
   return await finishSaved(result.png,result.digest,incurred);
  }catch(e){
   if(reservation)await db.rpc("finish_ai_budget",{p_id:reservation,p_state:modelContacted?"unknown":"failed"});
   if(modelContacted&&!rendered)await savePhase("unknown",{code:err(e)});
   if(rendered)await savePhase("raster_pending",{...savedAsset,code:err(e)});
   throw e;
  }
 };
 return run;
})();
