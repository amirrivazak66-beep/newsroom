import {telegramVideoGeometry,assertTelegramVideoGeometry} from './mp4-video-geometry.mjs';
// Private resend from an existing output only. Never clears a publication lock or invokes AI.
export async function previewStoredSubtitleGeometry({db,jobId,staffIds,base,send}){
 if(!/^[a-f0-9-]{36}$/i.test(jobId||''))throw Error('geometry_job_invalid');
 const j=await db.from('video_persian_jobs').select('id,item_id,actor_id,state,style_revision,translation').eq('id',jobId).maybeSingle(),job=j.data;
 if(j.error||!job||!['review','applied'].includes(job.state)||!staffIds.map(String).includes(String(job.actor_id)))throw Error('geometry_job_unavailable');
 const n=await db.from('news_items').select('id,telegram_chat_id,graphic_image_url,instagram_media,telegram_subtitle_job_id').eq('id',job.item_id).eq('telegram_chat_id',job.actor_id).maybeSingle(),item=n.data;
 if(n.error||!item||!(item.telegram_subtitle_job_id===jobId||item.instagram_media?.some(m=>m.subtitle_job_id===jobId)))throw Error('geometry_source_changed');
 const cover=item.graphic_image_url;if(typeof cover!=='string'||!cover.startsWith(base+'/storage/v1/object/public/radin-graphics/')||cover.length>4096)throw Error('geometry_cover_unavailable');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('private-geometry-v1|'+jobId+'|'+job.style_revision+'|'+cover));const hash=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
 const prior=await db.from('media_watermark_jobs').select('state,result').eq('source_hash',hash).maybeSingle();if(prior.error)throw Error('geometry_cache_unavailable');if(prior.data){if(prior.data.state==='ready')return {ok:true,reused:true,...prior.data.result};throw Error('geometry_preview_requires_review');}
 const f=await db.storage.from('instagram-imports').download('subtitles/'+jobId+'/watermark-layout-v2.mp4');if(f.error||!f.data||f.data.size>40*1024*1024)throw Error('geometry_output_unavailable');const bytes=new Uint8Array(await f.data.arrayBuffer()),geometry=telegramVideoGeometry(bytes);
 const claim=await db.from('media_watermark_jobs').insert({source_hash:hash,item_id:job.item_id,kind:'video',state:'processing'});if(claim.error)throw Error('geometry_preview_pending');
 let external=false;try{
  const form=new FormData();for(const [k,v]of Object.entries({chat_id:job.actor_id,...geometry,cover,supports_streaming:true,disable_notification:true,caption:'🎬 نسخهٔ بازفرستاده‌شده با ابعاد صحیح و کاور — پیش‌نمایش خصوصی؛ در کانال منتشر نشده است.\n\n'+String(job.translation?.headline_fa||'').slice(0,120)}))form.append(k,String(v));form.append('video',new Blob([bytes],{type:'video/mp4'}),'corrected-video.mp4');
  external=true;const receipt=await send(form);if(!receipt?.ok||!receipt.result?.video?.file_id||!Number.isSafeInteger(receipt.result?.message_id))throw Error('geometry_private_send_uncertain');assertTelegramVideoGeometry(receipt.result.video,geometry);
  const result={preview_id:receipt.result.message_id,file_id:receipt.result.video.file_id,...geometry,cover:true,preview_only:true};const saved=await db.from('media_watermark_jobs').update({state:'ready',result,updated_at:new Date().toISOString()}).eq('source_hash',hash).eq('state','processing');if(saved.error)throw Error('geometry_receipt_uncertain');return {ok:true,...result};
 }catch(e){await db.from('media_watermark_jobs').update({state:external?'unknown':'failed',error_code:/^\w+$/.test(e.message)?e.message:'geometry_preview_failed',updated_at:new Date().toISOString()}).eq('source_hash',hash).eq('state','processing');throw e;}
}
