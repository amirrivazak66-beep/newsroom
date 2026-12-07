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
 const lockedRadinMark="data:image/png;base64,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";
 function frame(data,story,topic,headline){
  const tags=[
   [/سلامت|پزشک|هورمون|تغذیه|درمان/u,"سلامت","#167a78","M52 24h18l7-9 9 18 7-9h19"],
   [/روان|انگیز|ذهن|عادت|رشد فردی/u,"انگیزه و ذهنیت","#b65320","M52 34l18-16 12 9 22-18m-14 0h14v14"],
   [/اقتصاد|مالی|بازار|بورس|سهام|بانک/u,"اقتصاد","#1b6b57","M55 32v-8m12 8V17m12 15V12m12 20V7"],
   [/ورزش|فوتبال|تیم/u,"ورزش","#904335","M62 7a13 13 0 1 0 0 26 13 13 0 0 0 0-26m-8 9 8-4 8 4-2 8H56z"],
   [/فناوری|هوش مصنوعی|دیجیتال/u,"فناوری","#4d5a92","M52 18h14m-7-7v14m21-12h14v14H80z"],
   [/سیاست|دولت|انتخابات/u,"سیاست","#565d86","M52 16l22-8 22 8M56 32h36m-31-13v10m13-10v10m13-10v10"],
   [/اجتماع|جامعه|آموزش|شغل/u,"جامعه","#496e7a","M52 15h34v15H61l-7 6v-6h-2zM58 21h22m-22 4h15"]
  ];
  const sample=[topic,headline].filter(x=>typeof x==="string").join(" ");
  const match=tags.find(row=>row[0].test(sample));
  const tag=String(topic??"").replace(/[^\p{Script=Arabic}\p{Nd}\s\u200c]/gu,"").trim().replace(/\s+/g," ").split(" ").slice(0,4).join(" ").slice(0,25);
  const label=tag&&/[\p{Script=Arabic}]/u.test(tag)?tag:(match?.[1]??"گزارش تصویری");
  const accent=match?.[2]??"#416778", motif=match?.[3]??"M52 12h38m-38 8h26m-26 8h16";
  const h=story?1920:1350, header=story?152:27, start=story?305:149, end=story?1558:1199, footer=story?1618:1246;
  const logoW=story?226:192, logoH=story?133:101, logoX=1016-logoW;
  const t=(s,x,y,sz,fill="#fff")=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="'+fill+'" font-size="'+sz+'" font-family="Vazirmatn">'+s+'</text>';
  const lines=(y)=>'<path d="M56 '+y+'H1024" fill="none" stroke="'+accent+'" stroke-opacity=".38" stroke-width="2"/>';
  const decoration=(y,bottom)=>'<g fill="none" stroke="'+accent+'" stroke-opacity="'+(bottom?".26":".32")+'" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="'+(bottom?'M85 1838C285 1750 368 1857 540 1815s264-22 456 10':'M80 119C308 57 380 123 542 77s226 45 458-21')+'"/><g transform="translate('+ (bottom?'397':'367')+' '+y+') scale(2.2)"><path d="'+motif+'"/></g></g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="'+h+'" viewBox="0 0 1080 '+h+'">'
   +'<rect width="1080" height="'+h+'" fill="#faf7ef"/><rect x="22" y="'+(story?21:19)+'" width="1036" height="'+(story?1878:1312)+'" rx="26" fill="none" stroke="'+accent+'" stroke-opacity=".46" stroke-width="2"/>'
   +(story?decoration(40,false):'')
   +'<rect x="'+logoX+'" y="'+header+'" width="'+logoW+'" height="'+logoH+'" rx="16" fill="#14253d"/><image href="'+lockedRadinMark+'" x="'+(logoX+7)+'" y="'+(header+3)+'" width="'+(logoW-14)+'" height="'+(logoH-6)+'" preserveAspectRatio="xMidYMid meet"/>'
   +'<rect x="58" y="'+(header+15)+'" width="300" height="45" rx="16" fill="'+accent+'"/>'+t(label,208,header+46,24)
   +lines(header+logoH+8)
   +'<image href="'+data+'" x="34" y="'+start+'" width="1012" height="'+(end-start)+'" preserveAspectRatio="xMidYMid meet"/>'
   +t("تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین",540,footer-19,story?30:24,"#162842")
   +'<rect x="50" y="'+footer+'" width="980" height="61" rx="17" fill="#162842"/>'
   +'<g transform="translate(0 '+footer+')" fill="none" stroke="#fff" stroke-width="2"><path opacity=".34" d="M540 13v36"/><path transform="translate(0 -38)" stroke-linejoin="round" d="M172 70l24-10-5 20-7-7-5 4 1-7zM180 70l16-10"/><g transform="translate(0 -38)"><circle cx="665" cy="70" r="11"/><path d="M666 60l3 4-2 2 3 2-1 5-4 3-2-4-4-2 2-3-3-2m13 8 3-1"/></g></g>'
   +t("@RadinNews",286,footer+41,25)+t("khabarradin.ir",812,footer+41,25)
   +(story?decoration(1750,true):'')+'</svg>';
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
      model,size:"1024x1024",estimatedUsd:estimate,maximumAuthorizedUsd:reserveUsd,fxToman:fx,expiresAt:new Date(Date.now()+quoteMinutes*60000).toISOString()});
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
   const output=(story)=>new Resvg(frame(image,story,j.copy.posters?.[0]?.kicker,j.copy.posters?.[0]?.headline),{font:{fontBuffers:fonts0,defaultFontFamily:"Vazirmatn",loadSystemFonts:false}}).render().asPng();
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
