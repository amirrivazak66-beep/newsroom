import {inspectTelegramPublicationLogo,logoGateMessage} from "../_shared/telegram_logo_gate.ts";
import { watermarkAsset } from '../_shared/media-watermark.mjs';
import {publishInstagramAlbum,publishInstagramSiteThumbnail} from "../_shared/instagram-album-publication.mjs";
import {instagramPublicationPlan} from "../_shared/instagram-media.mjs";
import {blockedNewsSource} from "../_shared/news-source-policy.mjs";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";
import { authorizeWorkflow } from "../_shared/auth.ts";
import { editorialCaption, editorialPublishError } from "../_shared/editorial.ts";
import { recordDiagnostic } from "../_shared/diagnostics.ts";
const publishCors={"Access-Control-Allow-Origin":"https://amirrivazak66-beep.github.io","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json; charset=utf-8"};
const publishJson=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:publishCors});
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:publishCors});
 if(req.method!=='POST')return publishJson({error:'POST required'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'';
 if(!url||!key)return publishJson({error:'server_configuration_missing'},500);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await authorizeWorkflow(db,req,key,secret);
 if(!auth.ok)return publishJson({error:auth.error},auth.status);
 let body:any;try{const raw=await req.text();if(raw.length>10000)return publishJson({error:'request_too_large'},413);body=JSON.parse(raw);}catch{return publishJson({error:'invalid_json'},400);}
 if(!/^[0-9a-f-]{36}$/i.test(String(body.id||''))||!['publish','publish_text','reject'].includes(body.action))return publishJson({error:'invalid_publication_request'},400);
 if(body.action==='reject'){
  if(auth.mode==='cron')return publishJson({error:'human_action_required'},403);
  const {data,error}=await db.from('news_items').update({review_status:'rejected',scheduled_at:null}).eq('id',body.id).eq('published',false).not('publication_state','in','(claimed,sending,unknown)').select('id').maybeSingle();
  return error||!data?publishJson({error:'story_not_rejectable'},409):publishJson({ok:true,action:'rejected'});
 }
 const scheduled=body.scheduled===true;
 if(scheduled&&auth.mode!=='cron'||!scheduled&&auth.mode==='cron')return publishJson({error:'invalid_publication_mode'},403);
 const {data:claim,error:claimError}=await db.rpc('claim_editorial_publication_v2',{p_item_id:body.id,p_actor:auth.actor,p_scheduled:scheduled,p_expected_revision:Number.isInteger(body.expected_revision)?body.expected_revision:null,p_immediate:body.immediate===true&&auth.mode!=='cron'});
 if(claimError)return publishJson({error:'publication_claim_failed'},503);
 if(claim?.error)return publishJson({error:claim.error,retryable:false},claim.status||409);
 if(!claim?.attempt_id||!claim.payload)return publishJson({error:'publication_claim_failed'},503);
 const trace=claim.trace_id,attempt=claim.attempt_id;
 const finish=async(state:string,code:string|null=null,messageId:number|null=null,retryable=false,retrySeconds=60)=>db.rpc('finish_publication_send',{p_attempt:attempt,p_message_id:messageId,p_state:state,p_error:code,p_retryable:retryable,p_retry_seconds:retrySeconds});
 const textOnly=body.action==='publish_text';
 const validationPayload=textOnly?{...claim.payload,graphic_url:claim.payload.graphic_url||'https://text-only.invalid'}:claim.payload;
 const invalid=editorialPublishError(validationPayload,claim.destination);
 const token=Deno.env.get('BOT_TOKEN')||'';
 if(invalid||!token){await finish('blocked',invalid||'bot_token_missing');return publishJson({error:invalid||'bot_token_missing',trace_id:trace,retryable:false},invalid==='caption_too_long'?413:409);}
 if(claim.payload.source_type==='instagram'&&blockedNewsSource({title:claim.payload.source_name,text:claim.payload.body})){await finish('blocked','blocked_source_policy');return publishJson({error:'blocked_source_policy',retryable:false},409);}
 if(claim.payload.instagram_mode==='original'&&claim.payload.instagram_media){try{instagramPublicationPlan(claim.payload,claim.destination);}catch{await finish('blocked','instagram_manifest_invalid');return publishJson({error:'instagram_manifest_invalid',retryable:false},422);}}
 const logo=await inspectTelegramPublicationLogo(db,body.id,{payload:claim.payload});
 if(logo.decision!=='clear'){
  const code=logo.decision==='blocked'?'publication_source_logo_blocked':'publication_source_logo_review';
  await finish('blocked',code);
  await db.from('bot_activity').insert({event_type:'publication_logo_guard',item_id:body.id,actor:'system',details:{reason:code,frame:logo.frame||null,media:logo.media||null}});
  return publishJson({error:code,message:logoGateMessage(logo),retryable:false},409);
 }
 let watermarkedPublicationPhoto:string|null=null,publicationCover:string|null=null,publicationClaim=claim;
 try{
  if(claim.payload.instagram_mode==='original'&&Array.isArray(claim.payload.instagram_media)){
   const media=[],covers=new Map<string,string>();for(const m of claim.payload.instagram_media){if(m.type==='video'&&m.cover){if(!covers.has(m.cover))covers.set(m.cover,await watermarkAsset(body.id,m.cover));media.push({...m,cover:covers.get(m.cover)});}else media.push(m);}
   publicationClaim={...claim,payload:{...claim.payload,instagram_media:media}};
  }else if(claim.payload.video_file_id){publicationCover=textOnly?claim.payload.original_image_url:await watermarkAsset(body.id,claim.payload.graphic_url);}
  else watermarkedPublicationPhoto=await watermarkAsset(body.id,textOnly?claim.payload.original_image_url:claim.payload.graphic_url);
 }catch{await finish('blocked','template_image_not_ready');return publishJson({error:'template_image_not_ready',retryable:false},409);}
 const {data:started,error:startError}=await db.rpc('start_publication_send',{p_attempt:attempt});
 if(startError||started!==true)return publishJson({error:'publication_start_uncertain',trace_id:trace,retryable:false},409);
 if(claim.payload.instagram_mode==='original'&&claim.payload.instagram_media){
  try{const sent=await publishInstagramAlbum(db,publicationClaim,token);const saved=await finish(sent.state,sent.error||null,sent.message_id||null,sent.retryable===true,sent.retry_seconds||60);if(saved.error||saved.data!==true)return publishJson({ok:false,state:'unknown',error:'receipt_commit_uncertain',retryable:false},202);if(sent.state==='sent'){try{await publishInstagramSiteThumbnail(db,body.id,claim.payload);}catch{await db.from('news_items').update({image_url:null}).eq('id',body.id).eq('published',true);await recordDiagnostic(db,{trace_id:trace,item_id:body.id,component:'publication',operation:'site_thumbnail',error_code:'instagram_thumbnail_unavailable'});}}return publishJson({ok:sent.state==='sent',state:sent.state,error:sent.error,message_id:sent.message_id,trace_id:trace,retryable:sent.retryable===true},sent.state==='sent'?200:sent.state==='unknown'?202:sent.retryable?429:422);}catch{await finish('unknown','instagram_send_uncertain');return publishJson({error:'instagram_send_uncertain',state:'unknown',retryable:false},202);}
 }
 const caption=editorialCaption(validationPayload,claim.destination);
 try{
  const video=claim.payload.video_file_id;const method=video?'sendVideo':'sendPhoto';
  const telegramBody=video?{chat_id:claim.destination,video,cover:publicationCover,caption,parse_mode:'HTML',supports_streaming:true}:{chat_id:claim.destination,photo:watermarkedPublicationPhoto,caption,parse_mode:'HTML'};
  const response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(telegramBody),signal:AbortSignal.timeout(45000)});
  const result=await response.json().catch(()=>null);
  if(response.ok&&result?.ok===true&&Number.isSafeInteger(result.result?.message_id)){
   const messageId=result.result.message_id;const completed=await finish('sent',null,messageId);
   if(completed.error||completed.data!==true){await recordDiagnostic(db,{trace_id:trace,item_id:body.id,component:'publication',operation:'persist_receipt',error_code:'receipt_commit_uncertain'});return publishJson({ok:false,state:'unknown',error:'receipt_commit_uncertain',message_id:messageId,trace_id:trace,retryable:false},202);}
   if(claim.payload.source_type==='instagram'){try{await publishInstagramSiteThumbnail(db,body.id,claim.payload);}catch{await db.from('news_items').update({image_url:null}).eq('id',body.id).eq('published',true);}}
   await db.from('bot_activity').insert({event_type:'published',item_id:body.id,actor:auth.actor,details:{message_id:messageId,revision:claim.revision,trace_id:trace}});
   await recordDiagnostic(db,{trace_id:trace,item_id:body.id,component:'publication',operation:'send',severity:'info',outcome:'success',metadata:{revision:claim.revision}});
   return publishJson({ok:true,message_id:messageId,trace_id:trace,revision:claim.revision});
  }
  // Only an explicit Telegram rejection is a known non-send. Network errors,
  // invalid receipts and 5xx responses cannot be retried safely automatically.
  const explicitRejection=result?.ok===false&&response.status>=400&&response.status<500;
  if(explicitRejection){const retryable=response.status===429;await finish(retryable?'failed':'blocked','telegram_'+response.status,null,retryable,Number(result.parameters?.retry_after)||60);return publishJson({error:'telegram_'+response.status,trace_id:trace,retryable},retryable?429:422);}
  await finish('unknown','telegram_receipt_uncertain');
 }catch{await finish('unknown','telegram_network_uncertain');}
 await recordDiagnostic(db,{trace_id:trace,item_id:body.id,component:'publication',operation:'send',error_code:'publication_unknown'});
 return publishJson({ok:false,state:'unknown',error:'publication_unknown',trace_id:trace,retryable:false},202);
});
