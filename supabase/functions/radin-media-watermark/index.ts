import {previewStoredSubtitleGeometry} from '../_shared/video-geometry-preview.mjs';
import {mp4VideoGeometry,telegramVideoGeometry,assertTelegramVideoGeometry} from '../_shared/mp4-video-geometry.mjs';
import {cleanSubtitleVideo} from '../_shared/subtitle-layout-source.mjs';
import {videoWatermarkVersion,SUBTITLE_WATERMARK_VERSION} from '../_shared/video-layout.mjs';
import {assertWatermarkAudioPreserved,watermarkMp4Duration,watermarkTelegramFilePath} from '../_shared/media-watermark.mjs';
import {cleanGeneratedTemplateUrl} from '../_shared/generated-image-policy.mjs';
import { publicSourceFetch } from '../_shared/public-fetch.ts';
import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
import {WATERMARK_LOGO,WATERMARK_VERSION,INSTAGRAM_SAFE_FOOTER_VERSION,INSTAGRAM_SAFE_FOOTER_LINKS,watermarkTransform,instagramSafeFooterTransform,cloudSignature,wmBoundedBytes,watermarkMagic} from '../_shared/media-watermark.mjs';
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
const uuid=(v:unknown)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(v));
const sha=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return json({error:'POST required'},405);
 const base=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',internal=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'';
 if(!base||!key)return json({error:'server_configuration_missing'},503);
 const db=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}});
 let instagramFooter=false;
 let allowed=Boolean(internal&&req.headers.get('authorization')==='Bearer '+key&&req.headers.get('x-radin-telegram-secret')===internal);
 const cron=req.headers.get('x-radin-cron-secret');if(!allowed&&cron){const r=await db.rpc('verify_radin_cron_secret',{candidate:cron});allowed=!r.error&&r.data===true;}
 if(!allowed)return json({error:'Unauthorized'},401);
 let body:any;try{const text=await req.text();if(text.length>1100000)return json({error:'request_too_large'},413);body=JSON.parse(text);}catch{return json({error:'invalid_json'},400);}
 const cloud=(Deno.env.get('CLOUDINARY_CLOUD_NAME')||'').trim(),api=(Deno.env.get('CLOUDINARY_API_KEY')||'').trim(),secret=(Deno.env.get('CLOUDINARY_API_SECRET')||'').trim(),bot=Deno.env.get('BOT_TOKEN')||'';
 const configured=/^[a-z0-9_-]+$/i.test(cloud)&&/^\d+$/.test(api)&&Boolean(secret&&bot);
 if((body.op||body.asset_url)&&!configured)return json({error:'watermark_not_configured'},503);
 async function upload(bytes:Uint8Array,type:string,id:string,logo=false,subtitled=false){
  if(!logo){
   const usageResponse=await fetch('https://api.cloudinary.com/v1_1/'+cloud+'/usage',{headers:{authorization:'Basic '+btoa(api+':'+secret)},redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!usageResponse.ok)throw Error('watermark_quota_unavailable');const usage=await usageResponse.json();
   const used=Number(usage.credits?.usage),limit=Number(usage.credits?.limit);if(!Number.isFinite(used)||!Number.isFinite(limit)||limit<=0)throw Error('watermark_quota_unavailable');if(used>=limit*0.8)throw Error('watermark_quota_limit');
  }
  const params:any={public_id:id,timestamp:Math.floor(Date.now()/1000),overwrite:'false',type:logo?'upload':'authenticated'};
  if(!logo)params.transformation=instagramFooter?instagramSafeFooterTransform(type):watermarkTransform(type,subtitled);
  const form=new FormData();for(const [k,v]of Object.entries(params))form.append(k,String(v));form.append('api_key',api);form.append('signature_algorithm','sha256');form.append('signature',await cloudSignature(params,secret));form.append('file',new Blob([bytes],{type:type==='video'?'video/mp4':'image/png'}),type==='video'?'media.mp4':'media.png');
  const response=await fetch('https://api.cloudinary.com/v1_1/'+cloud+'/'+type+'/upload',{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(65000)});const out=await response.json();
  if(!response.ok||out.error||!out.public_id)throw Error('watermark_provider_rejected');
  if(type==='video'&&Number(out.duration)>180)throw Error('watermark_duration_limit');
  return out;
 }
 async function resultBytes(asset:any,type:string){
  const suffix='v'+asset.version+'/'+asset.public_id+'.'+asset.format;
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(suffix+secret)));let binary='';for(const b of digest)binary+=String.fromCharCode(b);const sig=btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').slice(0,8);
  return wmBoundedBytes(await fetch('https://res.cloudinary.com/'+cloud+'/'+type+'/authenticated/s--'+sig+'--/'+suffix,{redirect:'error',signal:AbortSignal.timeout(25000)}),type==='video'?25*1024*1024:10*1024*1024);
 }
 if(body.op==='cloudinary_usage'){
  try{const response=await fetch('https://api.cloudinary.com/v1_1/'+cloud+'/usage',{headers:{authorization:'Basic '+btoa(api+':'+secret)},redirect:'error',signal:AbortSignal.timeout(10000)});if(!response.ok)return json({error:'cloudinary_usage_unavailable'},502);const u=await response.json();const pick=x=>x?Object.fromEntries(['usage','limit','used_percent','credits_usage'].filter(k=>Number.isFinite(x[k])).map(k=>[k,x[k]])):null;return json({ok:true,plan:u.plan||null,last_updated:u.last_updated||null,date_requested:u.date_requested||null,credits:pick(u.credits),transformations:pick(u.transformations),storage:pick(u.storage),bandwidth:pick(u.bandwidth)});}catch{return json({error:'cloudinary_usage_unavailable'},502);}
 }
 if(body.op==='preview_subtitle_geometry'){
  try{const assistants=await db.from('telegram_assistants').select('telegram_user_id').eq('active',true);if(assistants.error)throw Error('geometry_staff_unavailable');const staff=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462',...assistants.data.map(a=>String(a.telegram_user_id))];const result=await previewStoredSubtitleGeometry({db,jobId:body.job_id,staffIds:staff,base,send:async form=>{const r=await fetch('https://api.telegram.org/bot'+bot+'/sendVideo',{method:'POST',body:form,signal:AbortSignal.timeout(45000)});return r.json();}});return json(result);}catch(e){return json({error:/^\w+$/.test(e.message)?e.message:'geometry_preview_failed'},409);}
 }
 if(body.op==='inspect_subtitle_geometry'){
  if(!uuid(body.job_id))return json({error:'invalid_job'},400);
  const r=await db.from('video_persian_jobs').select('id,source_path,output_path').eq('id',body.job_id).maybeSingle();if(r.error||!r.data)return json({error:'video_not_found'},404);
  try{const result={};for(const [kind,path]of Object.entries({source:r.data.source_path,subtitled:r.data.output_path,watermarked:'subtitles/'+r.data.id+'/watermark-layout-v2.mp4'})){if(!path)continue;const f=await db.storage.from('instagram-imports').download(String(path));if(f.error||!f.data){result[kind]={missing:true};continue;}if(f.data.size>40*1024*1024)throw Error('video_geometry_size_limit');result[kind]=mp4VideoGeometry(new Uint8Array(await f.data.arrayBuffer()));}return json({ok:true,geometry:result});}catch{return json({error:'video_geometry_inspection_failed'},422);}
 }
 if(body.op==='provision_logo'){
  if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(body.logo||''))return json({error:'invalid_logo'},400);
  try{const bytes=Uint8Array.from(atob(body.logo.split(',')[1]),c=>c.charCodeAt(0));if(bytes.length>800000||!watermarkMagic(bytes,'image'))return json({error:'invalid_logo'},400);const a=await upload(bytes,'image',WATERMARK_LOGO,true);return json({ok:true,logo_id:a.public_id});}catch{return json({error:'logo_provision_failed'},502);}
 }
 if(body.op==='self_test'){
  if(!['image','video'].includes(body.type)||!/^[A-Za-z0-9+/=]+$/.test(body.data||'')||body.data.length>900000)return json({error:'invalid_test_media'},400);
  try{const input=Uint8Array.from(atob(body.data),c=>c.charCodeAt(0));if(!watermarkMagic(input,body.type))throw Error('watermark_media_invalid');
   const hash=await sha(body.data),asset=await upload(input,body.type,'newsroom/tests/'+hash),out=await resultBytes(asset,body.type);
   const path='watermark-tests/'+hash+(body.type==='video'?'.mp4':'.png');const r=await db.storage.from('instagram-imports').upload(path,out,{contentType:body.type==='video'?'video/mp4':'image/png',upsert:true});if(r.error)throw Error('watermark_storage_failed');
   const signed=await db.storage.from('instagram-imports').createSignedUrl(path,3600);if(signed.error)throw Error('watermark_test_link_failed');
   return json({ok:true,url:signed.data.signedUrl,bytes:out.length,width:asset.width,height:asset.height,duration:asset.duration||null});
  }catch(e){return json({ok:false,error:/^(?:watermark|template)_[a-z_]+$/.test(String(e.message))?e.message:'watermark_test_failed'},502);}
 }
 if(!uuid(body.item_id))return json({error:'invalid_item'},400);
 const {data:item,error}=await db.from('news_items').select('id,source_type,telegram_chat_id,published,review_status,graphic_image_url,original_image_url,video_file_id,telegram_subtitle_job_id,instagram_mode,instagram_media,telegram_generate_graphic,editorial_revision,publication_state,instagram_processing_choice').eq('id',body.item_id).maybeSingle();
 if(error||!item||(item.published&&!body.asset_url)||item.review_status==='rejected')return json({error:'watermark_item_unavailable'},409);
 if(!body.asset_url&&body.op!=='preview_subtitle_layout'&&['claimed','sending','unknown','sent'].includes(item.publication_state))return json({error:'watermark_publication_locked'},409);
 const owners=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462'];
 const assistants=await db.from('telegram_assistants').select('telegram_user_id').eq('active',true);if(assistants.error)return json({error:'watermark_staff_lookup_failed'},503);
 if(item.telegram_chat_id!==null&&![...owners,...assistants.data.map((a:any)=>String(a.telegram_user_id))].includes(String(item.telegram_chat_id)))return json({ok:true,skipped:'non_staff_brand',...(body.asset_url?{url:body.asset_url}:{})});
 if(!body.asset_url&&item.source_type==='telegram'&&item.video_file_id&&!item.telegram_subtitle_job_id){
  const preference=await db.from('plain_video_watermark_preferences').select('enabled').eq('actor_id',item.telegram_chat_id).maybeSingle();if(preference.error)return json({error:'watermark_policy_unavailable'},503);
  if(preference.data?.enabled!==true)return json({ok:true,processed:0,skipped:'plain_telegram_video_watermark_disabled'});
 }
 if(!body.asset_url&&['direct','poster'].includes(item.instagram_processing_choice)&&!item.telegram_subtitle_job_id&&!item.instagram_media?.some((m:any)=>m.subtitle_job_id))return json({ok:true,processed:0,skipped:'instagram_explicit_no_watermark'});
 if(!configured)return json({error:'watermark_not_configured'},503);
 instagramFooter=item.instagram_processing_choice==='watermark'&&item.instagram_mode==='original';
 const daily=await db.from('media_watermark_jobs').select('source_hash',{count:'exact',head:true}).gte('created_at',new Date(Date.now()-86400000).toISOString());
 if(daily.error)return json({error:'watermark_cache_unavailable'},503);
 const started=Date.now();
 async function transform(source:string,type:string,index:number){
  const subtitle=type==='video'?await cleanSubtitleVideo(db,item,source):null;
  const version=instagramFooter?INSTAGRAM_SAFE_FOOTER_VERSION:subtitle?SUBTITLE_WATERMARK_VERSION:WATERMARK_VERSION;
  const hash=await sha(version+'|'+item.id+'|'+type+'|'+(subtitle?.identity||source));
  const prior=await db.from('media_watermark_jobs').select('*').eq('source_hash',hash).maybeSingle();if(prior.error)throw Error('watermark_cache_unavailable');
  if(prior.data){if(prior.data.state==='ready')return prior.data.result;throw Error(prior.data.state==='processing'?'watermark_pending':prior.data.error_code==='watermark_duration_limit'?'watermark_duration_limit':prior.data.state==='failed'&&['watermark_telegram_download_limit','watermark_file_too_large','watermark_telegram_file_unavailable','watermark_telegram_download_busy','watermark_media_invalid'].includes(prior.data.error_code)?prior.data.error_code:'watermark_requires_review');}
  if(Number(daily.count)>=60)throw Error('watermark_daily_limit');
  if(Date.now()-started>75000)throw Error('watermark_resume_required');
  const claimed=await db.from('media_watermark_jobs').insert({source_hash:hash,item_id:item.id,kind:type,state:'processing'});if(claimed.error)throw Error('watermark_pending');
  let submitted=false;
  try{
   let response;
   if(subtitle)response=subtitle.response;
   else if(type==='image'&&/^https?:\/\//.test(source)){if(source.startsWith(base+'/storage/v1/object/public/radin-graphics/'))response=await fetch(source,{redirect:'error',signal:AbortSignal.timeout(15000)});else if(source===item.original_image_url)response=await publicSourceFetch(source,{redirect:'error',signal:AbortSignal.timeout(15000)});else throw Error('watermark_source_invalid');}
   else{
    if(!/^[A-Za-z0-9_-]{10,1000}$/.test(source))throw Error('watermark_source_invalid');
    const r=await fetch('https://api.telegram.org/bot'+bot+'/getFile',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({file_id:source}),signal:AbortSignal.timeout(15000)});const f=await r.json().catch(()=>null);
    const filePath=watermarkTelegramFilePath(r.status,f);
    response=await fetch('https://api.telegram.org/file/bot'+bot+'/'+filePath,{redirect:'error',signal:AbortSignal.timeout(20000)});
   }
   const bytes=await wmBoundedBytes(response,type==='video'?20*1024*1024:10*1024*1024);if(!watermarkMagic(bytes,type))throw Error('watermark_media_invalid');
   if(type==='video'&&(watermarkMp4Duration(bytes)??0)>180)throw Error('watermark_duration_limit');
   submitted=true;const asset=await upload(bytes,type,'newsroom/media/'+hash,false,Boolean(subtitle));
   const output=await resultBytes(asset,type);if(!watermarkMagic(output,type))throw Error('watermark_output_invalid');if(type==='video')assertWatermarkAudioPreserved(bytes,output);
   let result:any,previewUrl=null;if(subtitle){const path='subtitles/'+subtitle.jobId+'/watermark-layout-v2.mp4',stored=await db.storage.from('instagram-imports').upload(path,output,{contentType:'video/mp4',upsert:true});if(stored.error)throw Error('watermark_storage_failed');const signed=await db.storage.from('instagram-imports').createSignedUrl(path,3600);if(signed.error)throw Error('watermark_storage_failed');previewUrl=signed.data?.signedUrl;}
   if(type==='image'&&/^https?:\/\//.test(source)){
    const path='watermark/'+item.id+'/'+hash+'.png';const saved=await db.storage.from('radin-graphics').upload(path,output,{contentType:'image/png',upsert:false});if(saved.error)throw Error('watermark_storage_failed');
    result={url:db.storage.from('radin-graphics').getPublicUrl(path).data.publicUrl,kind:type,bytes:output.length};
   }else{
    const geometry=type==='video'?telegramVideoGeometry(output):null;const form=new FormData();if(geometry)for(const [k,v]of Object.entries(geometry))form.append(k,String(v));form.append('chat_id',String(item.telegram_chat_id));form.append(type==='video'?'video':'photo',new Blob([output],{type:type==='video'?'video/mp4':'image/png'}),type==='video'?'watermarked.mp4':'watermarked.png');form.append('caption',subtitle?'🎞 پیش‌نمایش خصوصی با جانمایی اصلاح‌شده؛ این ارسال، انتشار در کانال نیست.':('🎞 نسخهٔ واترمارک‌شده — پیش‌نمایش خصوصی؛ هنوز منتشر نشده است.'+(instagramFooter?INSTAGRAM_SAFE_FOOTER_LINKS:'')));form.append('supports_streaming','true');form.append('disable_notification','true');
    const r=await fetch('https://api.telegram.org/bot'+bot+'/'+(type==='video'?'sendVideo':'sendPhoto'),{method:'POST',body:form,signal:AbortSignal.timeout(30000)});const sent=await r.json();const fileId=type==='video'?sent.result?.video?.file_id:sent.result?.photo?.at(-1)?.file_id;if(!r.ok||!sent.ok||!fileId)throw Error('watermark_private_preview_failed');
    if(geometry)assertTelegramVideoGeometry(sent.result.video,geometry);result={file_id:fileId,...(geometry||{}),kind:type,bytes:output.length,preview_id:sent.result.message_id,...(previewUrl?{url:previewUrl}:{})};
   }
   const done=await db.from('media_watermark_jobs').update({state:'ready',result,updated_at:new Date().toISOString()}).eq('source_hash',hash).eq('state','processing');if(done.error)throw Error('watermark_receipt_uncertain');return result;
  }catch(e){await db.from('media_watermark_jobs').update({state:submitted?'unknown':'failed',error_code:/^(?:watermark|template)_[a-z_]+$/.test(String(e.message))?e.message:'watermark_failed',updated_at:new Date().toISOString()}).eq('source_hash',hash).eq('state','processing');throw e;}
 }
 try{
  if(body.op==='preview_subtitle_layout'){const m=item.video_file_id&&item.telegram_subtitle_job_id?{file_id:item.video_file_id,index:0}:item.instagram_media?.find((m:any)=>m.type==='video'&&m.subtitle_job_id);if(!m)throw Error('watermark_subtitle_source_unavailable');const out=await transform(m.file_id,'video',m.index);return json({ok:true,preview_only:true,...out});}
  if(body.asset_url){if(typeof body.asset_url!=='string'||(!body.asset_url.startsWith(base+'/storage/v1/object/public/radin-graphics/')&&body.asset_url!==item.original_image_url))throw Error('watermark_source_invalid');const clean=await cleanGeneratedTemplateUrl(db,base,item.id,body.asset_url,{required:body.asset_url===item.graphic_image_url&&item.telegram_generate_graphic!==false});if(clean)return json({ok:true,url:clean,skipped:'generated_template_no_watermark'});if(body.asset_url.includes('/watermark/'))return json({ok:true,url:body.asset_url,cached:true});const out=await transform(body.asset_url,'image',0);return json({ok:true,url:out.url});}
  const update:any={};let count=0;
  const cleanGraphic=item.graphic_image_url?await cleanGeneratedTemplateUrl(db,base,item.id,item.graphic_image_url,{required:item.telegram_generate_graphic!==false}):null;
  if(cleanGraphic&&cleanGraphic!==item.graphic_image_url){update.graphic_image_url=cleanGraphic;count++;}
  if(item.instagram_mode==='original'&&Array.isArray(item.instagram_media)){
   let cover=null;
   if(item.telegram_generate_graphic&&item.graphic_image_url&&item.instagram_media.some((m:any)=>m.type==='video')){cover=cleanGraphic||item.graphic_image_url;}
   const media=[];for(let i=0;i<item.instagram_media.length;i++){const m=item.instagram_media[i],expected=instagramFooter?INSTAGRAM_SAFE_FOOTER_VERSION:videoWatermarkVersion(m);let next=m;if(body.op!=='clean_templates'&&m.watermark_version!==expected&&!(instagramFooter&&m.watermark_version==='radin-safe-footer-v1')){const out=await transform(m.file_id,m.type==='video'?'video':'image',i);next={...m,file_id:out.file_id||out.url,watermark_version:expected};count++;}if(m.type==='video'&&cover&&next.cover!==cover){next={...next,cover};count++;}media.push(next);}update.instagram_media=media;
  }else{
   if(body.op!=='clean_templates'&&item.graphic_image_url&&!cleanGraphic&&!item.graphic_image_url.includes('/watermark/')){const out=await transform(item.graphic_image_url,'image',0);update.graphic_image_url=out.url;count++;}
   if(body.op!=='clean_templates'&&item.video_file_id){const prior=await db.from('media_watermark_jobs').select('result').eq('item_id',item.id).eq('kind','video').eq('state','ready');if(prior.error)throw Error('watermark_cache_unavailable');if(!prior.data.some((r:any)=>r.result?.file_id===item.video_file_id)){const out=await transform(item.video_file_id,'video',1);update.video_file_id=out.file_id;count++;}}
  }
  if(count){const saved=await db.from('news_items').update(update).eq('id',item.id).eq('editorial_revision',item.editorial_revision).eq('published',false).not('publication_state','in','(claimed,sending,unknown,sent)').neq('review_status','rejected').select('id').maybeSingle();if(saved.error||!saved.data)throw Error('watermark_story_changed');}
  return json({ok:true,processed:count,version:WATERMARK_VERSION});
 }catch(e){const code=/^(?:watermark|template)_[a-z_]+$/.test(String(e.message))?e.message:'watermark_failed';return json({ok:false,error:code},409);}
});
