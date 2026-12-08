import {verifyManualStoryPair} from './approved-story-pair.mjs';
// Import an explicitly approved, saved artwork. Never calls a generation provider.
export async function deliverApprovedArtwork({db,job,botToken}:{db:any,job:any,botToken:string}){
 if(job.state==='ready'||job.state==='applied')return {job,reused:true};
 const receipt=job.provider_receipt?.manual_artwork;
 if(job.state!=='review'||receipt?.approved!==true||!/^([a-f0-9]{64})$/.test(receipt.sha256||'')||typeof receipt.png_base64!=='string'||receipt.png_base64.length>5000000)throw Error('approved_artwork_unavailable');
 const suppliedCaption=receipt.telegram_caption;
 if(suppliedCaption!==undefined&&(typeof suppliedCaption!=='string'||!suppliedCaption.trim()||Array.from(suppliedCaption).length>1024||suppliedCaption!==job.copy?.caption))throw Error('approved_artwork_caption_invalid');
 const bytes=Uint8Array.from(atob(receipt.png_base64),c=>c.charCodeAt(0));
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==receipt.sha256||bytes.length<24||bytes[0]!==137||bytes[1]!==80||bytes[2]!==78||bytes[3]!==71)throw Error('approved_artwork_invalid');
 const pairedStory=await verifyManualStoryPair(job,hash);
 const claim=await db.from('instagram_poster_jobs').update({state:'rendering',render_phase:'preparing',updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','review').eq('updated_at',job.updated_at).select('id').maybeSingle();
 if(claim.error||!claim.data)throw Error('approved_artwork_claim_failed');
 let sending=false;
 try{
  const path='instagram-posters/'+job.item_id+'/'+job.id+'/approved-'+hash+'.png';
  const upload=await db.storage.from('radin-graphics').upload(path,bytes,{contentType:'image/png',upsert:false});if(upload.error&&String(upload.error.statusCode)!=='409')throw Error('approved_artwork_storage_failed');
  const url=db.storage.from('radin-graphics').getPublicUrl(path).data.publicUrl;
  const check=await db.rpc('instagram_production_action',{p_actor:job.actor_id,p_action:'status',p_id:job.id,p_count:1,p_owner:true});if(check.error||check.data?.error)throw Error('approved_artwork_source_changed');
  const phase=await db.from('instagram_poster_jobs').update({render_phase:'sending',updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering').select('id').maybeSingle();if(phase.error||!phase.data)throw Error('approved_artwork_checkpoint_failed');
  const form=new FormData();form.append('chat_id',String(job.actor_id));form.append('photo',new Blob([bytes],{type:'image/png'}),'approved-poster.png');form.append('caption',suppliedCaption??'🎨 طرح نهایی تأییدشده — هر ۹ مورد خرید ملک\nهمان تصویر تأییدشده در گفتگو؛ در کانال منتشر نشده است.');
  sending=true;const response=await fetch('https://api.telegram.org/bot'+botToken+'/sendPhoto',{method:'POST',body:form,signal:AbortSignal.timeout(30000)}),sent=await response.json();
  if(!response.ok||!sent.ok||!sent.result?.photo?.at(-1)?.file_id)throw Error('approved_artwork_delivery_uncertain');
  if(suppliedCaption!==undefined&&sent.result.caption!==suppliedCaption)throw Error('approved_artwork_caption_delivery_uncertain');
  const outputs=[{index:0,type:'photo',url,file_id:sent.result.photo.at(-1).file_id,preview_id:sent.result.message_id,render_version:'user-approved-artwork-v1',sha256:hash}];
  const saved=await db.from('instagram_poster_jobs').update({state:'ready',outputs,render_phase:'complete',render_index:1,error_code:null,provider_receipt:{manual_artwork:{approved:true,sha256:hash,approved_in:'ChatGPT',previous_job:receipt.previous_job,...(suppliedCaption!==undefined?{caption_verified:true}:{}),...(pairedStory?{instagram_story:pairedStory,package_mode:'paired'}:receipt.telegram_only===true?{telegram_only:true,package_mode:'telegram_only'}:{})}},updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering').select('id').maybeSingle();if(saved.error||!saved.data)throw Error('approved_artwork_delivery_uncertain');
  // The saved media receipt is authoritative even if this optional control message fails.
  await fetch('https://api.telegram.org/bot'+botToken+'/sendMessage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:job.actor_id,text:'طرح تأییدشده آماده است. برای جایگزینی خروجی قبلی و دیدن تأیید صف، دکمهٔ زیر را بزنید. انتشار خودکار انجام نشده است.',reply_markup:{inline_keyboard:[[{text:'✅ استفاده از طرح تأییدشده و نمایش تأیید صف',callback_data:'igp:apply:'+job.id}],...(pairedStory?[[{text:'📥 بسته اینستاگرام',callback_data:'insta:export:'+job.item_id}]]:[]),[{text:'🔄 وضعیت همین طرح',callback_data:'igp:status:'+job.id}]]}}),signal:AbortSignal.timeout(15000)}).catch(()=>{});
  return {job:{id:job.id,state:'ready',outputs},publication:false};
 }catch(e){await db.from('instagram_poster_jobs').update({state:sending?'unknown':'failed',error_code:/^[a-z0-9_]+$/.test(e.message)?e.message:'approved_artwork_failed',updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','rendering');throw e;}
}
