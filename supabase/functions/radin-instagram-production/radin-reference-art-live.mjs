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
 function frame(data,story,logo,topic,headline){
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
  const h=story?1920:1350, header=story?164:34, start=story?291:148, end=story?1558:1199, footer=story?1618:1246;
  const logoW=story?190:166, logoH=story?108:74, logoX=1016-logoW;
  const t=(s,x,y,sz,fill="#fff")=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="'+fill+'" font-size="'+sz+'" font-family="Vazirmatn">'+s+'</text>';
  const lines=(y)=>'<path d="M56 '+y+'H1024" fill="none" stroke="'+accent+'" stroke-opacity=".38" stroke-width="2"/>';
  const decoration=(y,bottom)=>'<g fill="none" stroke="'+accent+'" stroke-opacity="'+(bottom?".26":".32")+'" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="'+(bottom?'M85 1838C285 1750 368 1857 540 1815s264-22 456 10':'M80 119C308 57 380 123 542 77s226 45 458-21')+'"/><g transform="translate('+ (bottom?'397':'367')+' '+y+') scale(2.2)"><path d="'+motif+'"/></g></g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="'+h+'" viewBox="0 0 1080 '+h+'">'
   +'<rect width="1080" height="'+h+'" fill="#faf7ef"/><rect x="22" y="'+(story?21:19)+'" width="1036" height="'+(story?1878:1312)+'" rx="26" fill="none" stroke="'+accent+'" stroke-opacity=".46" stroke-width="2"/>'
   +(story?decoration(40,false):'')
   +'<rect x="'+logoX+'" y="'+header+'" width="'+logoW+'" height="'+logoH+'" rx="16" fill="#162842"/><image href="'+logo+'" x="'+(logoX+10)+'" y="'+(header+5)+'" width="'+(logoW-20)+'" height="'+(logoH-10)+'" preserveAspectRatio="xMidYMid meet"/>'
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
   const output=(story)=>new Resvg(frame(image,story,logo,j.copy.posters?.[0]?.kicker,j.copy.posters?.[0]?.headline),{font:{fontBuffers:fonts0,defaultFontFamily:"Vazirmatn",loadSystemFonts:false}}).render().asPng();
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
