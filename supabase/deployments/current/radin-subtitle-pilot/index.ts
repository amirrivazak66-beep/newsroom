import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
// Inspect ISO BMFF track handlers, not arbitrary strings inside media samples.
function mp4TrackKinds(bytes){
 const tracks=new Set(),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const walk=(start,end,depth)=>{
  if(depth>5)throw Error('instagram_video_container_invalid');
  for(let at=start;at+8<=end;){
   let size=view.getUint32(at),header=8;
   const type=String.fromCharCode(...bytes.slice(at+4,at+8));
   if(size===1){if(at+16>end)throw Error('instagram_video_container_invalid');size=view.getUint32(at+8)*4294967296+view.getUint32(at+12);header=16;}
   if(size===0)size=end-at;
   if(!Number.isSafeInteger(size)||size<header||at+size>end)throw Error('instagram_video_container_invalid');
   if(['moov','trak','mdia'].includes(type))walk(at+header,at+size,depth+1);
   if(type==='hdlr'&&size>=header+12)tracks.add(String.fromCharCode(...bytes.slice(at+header+8,at+header+12)));
   at+=size;
  }
 };
 walk(0,bytes.length,0);return {video:tracks.has('vide'),audio:tracks.has('soun')};
}


// One explicitly authorized sample. No generic URL, model, item, chat or spend input.
const ITEM='f9c794ba-6ada-401a-a9c9-75f68f8c8655';
const EVENT='a8ac64bc-d43c-4efa-b6e8-ea9dd515b039';
const PATH='ig/269401462/4b55802d-92dd-41d0-bdf6-88609318e22a/0-audio-v1-40b6688d133fc457.mp4';
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return json({error:'POST required'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'',openai=Deno.env.get('OPENAI_API_KEY')||'';
 if(!url||!key)return json({error:'not_configured'},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 let allowed=Boolean(secret&&req.headers.get('authorization')==='Bearer '+key&&req.headers.get('x-radin-telegram-secret')===secret);
 const cron=req.headers.get('x-radin-cron-secret');if(!allowed&&cron){const r=await db.rpc('verify_radin_cron_secret',{candidate:cron});allowed=!r.error&&r.data===true;}
 if(!allowed)return json({error:'Unauthorized'},401);
 const body=await req.text();if(body.length>100||!['','{}'].includes(body.trim()))return json({error:'fixed_sample_only'},400);
 const prior=await db.from('ai_usage_events').select('status,raw_usage,estimated_cost_usd').eq('id',EVENT).maybeSingle();
 if(prior.error)return json({error:'receipt_unavailable'},503);
 if(prior.data)return prior.data.status==='succeeded'?json({ok:true,cached:true,transcript:prior.data.raw_usage?.transcript,estimated_cost_usd:prior.data.estimated_cost_usd}):json({error:'pilot_already_claimed_no_automatic_retry'},409);
 if(!openai)return json({error:'provider_not_configured'},503);
 const source=await db.from('news_items').select('published,publication_state').eq('id',ITEM).maybeSingle();
 if(source.error||!source.data||source.data.published||['claimed','sending','sent','unknown'].includes(source.data.publication_state))return json({error:'sample_not_available'},409);
 const audio=await db.storage.from('instagram-imports').download(PATH);if(audio.error||!audio.data||audio.data.size>10*1024*1024)return json({error:'sample_media_unavailable'},409);
 const bytes=new Uint8Array(await audio.data.arrayBuffer());if(!mp4TrackKinds(bytes).audio)return json({error:'sample_audio_missing'},409);
 // Fixed duration, fixed model, one provider request. Conservative second rounding.
 const maximumSeconds=48,perMinute=.006,maximumCost=maximumSeconds/60*perMinute;
 if(maximumCost>.02)return json({error:'approved_cap_exceeded'},402);
 const claim=await db.from('ai_usage_events').insert({id:EVENT,item_id:ITEM,provider:'openai',model:'whisper-1',task:'subtitle_transcription',task_kind:'text',status:'started',cost_known:false,raw_usage:{pilot:true,approved_cap_usd:.02}});
 if(claim.error)return json({error:'pilot_claim_failed_no_retry'},409);
 const budget=await db.rpc('reserve_ai_budget',{p_item:ITEM,p_kind:'text',p_provider:'openai'});
 if(budget.error||budget.data?.allowed!==true){await db.from('ai_usage_events').update({status:'failed',raw_usage:{pilot:true,error:'budget_denied'}}).eq('id',EVENT);return json({error:budget.data?.reason||'budget_unavailable'},402);}
 const reservation=budget.data.id;
 const form=new FormData();form.append('file',new Blob([bytes],{type:'video/mp4'}),'sample.mp4');form.append('model','whisper-1');form.append('language','en');form.append('response_format','verbose_json');form.append('timestamp_granularities[]','segment');form.append('temperature','0');
 let response:Response,result:any;
 try{response=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{authorization:'Bearer '+openai},body:form,redirect:'error',signal:AbortSignal.timeout(90000)});result=await response.json();}
 catch{await db.rpc('finish_ai_budget',{p_id:reservation,p_state:'unknown'});await db.from('ai_usage_events').update({status:'failed',raw_usage:{pilot:true,_radin_budget_id:reservation,error:'outcome_unknown'}}).eq('id',EVENT);return json({error:'transcription_outcome_unknown_no_retry'},502);}
 if(!response.ok){await db.rpc('finish_ai_budget',{p_id:reservation,p_state:response.status>=500?'unknown':'failed'});await db.from('ai_usage_events').update({status:'failed',raw_usage:{pilot:true,error:'provider_rejected',http_status:response.status}}).eq('id',EVENT);return json({error:'transcription_failed',status:response.status},502);}
 const duration=Number(result.duration),charge=Number((Math.ceil(duration)/60*perMinute).toFixed(8));
 if(!Number.isFinite(duration)||duration<=0||duration>maximumSeconds||!Array.isArray(result.segments)||typeof result.text!=='string'){
  await db.rpc('finish_ai_budget',{p_id:reservation,p_state:'unknown'});await db.from('ai_usage_events').update({status:'failed',raw_usage:{pilot:true,error:'invalid_provider_result'}}).eq('id',EVENT);return json({error:'transcription_result_requires_review'},502);
 }
 const transcript={text:result.text,language:result.language,duration,segments:result.segments.map((s:any)=>({start:s.start,end:s.end,text:s.text,avg_logprob:s.avg_logprob,no_speech_prob:s.no_speech_prob}))};
 const saved=await db.from('ai_usage_events').update({status:'succeeded',cost_known:true,estimated_cost_usd:charge,rate_snapshot:{usd_per_minute:perMinute,rounding:'ceil_second',pilot_cap_usd:.02},raw_usage:{pilot:true,_radin_budget_id:reservation,transcript}}).eq('id',EVENT);
 if(saved.error)return json({error:'transcription_receipt_uncertain_no_retry'},503);
 const settled=await db.from('ai_budget_reservations').update({state:'settled',charged_usd:charge,updated_at:new Date().toISOString()}).eq('id',reservation).eq('item_id',ITEM).eq('state','held').select('id').maybeSingle();
 if(settled.error||!settled.data)return json({error:'transcription_budget_settlement_requires_review'},503);
 await db.rpc('queue_ai_budget_alerts');
 return json({ok:true,transcript,estimated_cost_usd:charge});
});
