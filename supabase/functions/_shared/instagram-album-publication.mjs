import {instagramPublicationPlan} from './instagram-media.mjs';
// Whole-attempt safety takes priority over automatically repeating a partial album.
export async function publishInstagramAlbum(db,claim,token,{fetcher=fetch}={}){
 const plan=instagramPublicationPlan(claim.payload,claim.destination);let root=null;const all=[];
 for(let i=0;i<plan.length;i++){
  const {error:claimError}=await db.from('instagram_publication_parts').insert({attempt_id:claim.attempt_id,part_index:i,state:'sending'});if(claimError)return {state:'unknown',error:'instagram_part_claim_uncertain',message_id:root};
  const storeUncertain=async error=>{
   try { await db.from('instagram_publication_parts').update({state:'unknown',telegram_message_ids:[]}).eq('attempt_id',claim.attempt_id).eq('part_index',i); } catch { /* the attempt itself remains locked as unknown */ }
   return {state:'unknown',error,message_id:root,retryable:false};
  };
  let response,result;
  try{response=await fetcher('https://api.telegram.org/bot'+token+'/'+plan[i].method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:claim.destination,...plan[i].body,...(root?{reply_parameters:{message_id:root,allow_sending_without_reply:false}}:{})}),signal:AbortSignal.timeout(45000)});}catch{return storeUncertain('instagram_send_transport_uncertain');}
  try{result=await response.json();}catch{return storeUncertain('instagram_send_response_unreadable');}
  const messages=Array.isArray(result?.result)?result.result:[result?.result];const expected=plan[i].method==='sendMediaGroup'?plan[i].body.media.length:1;
  if(!response.ok||result?.ok!==true||messages.length!==expected||messages.some(m=>!Number.isSafeInteger(m?.message_id)||m.message_id<=0)){
   const rejected=response.status>=400&&response.status<500&&result?.ok===false;
   const retryable=!root&&rejected&&response.status===429;const state=retryable?'failed':!root&&rejected?'blocked':'unknown';await db.from('instagram_publication_parts').update({state:state==='failed'?'blocked':state,telegram_message_ids:[]}).eq('attempt_id',claim.attempt_id).eq('part_index',i);
   return {state,error:rejected?(root?'instagram_partial_send':'instagram_rejected'):response.status>=500?'instagram_send_upstream_uncertain':'instagram_send_receipt_invalid',message_id:root,retryable,retry_seconds:retryable?Math.max(1,Number(result.parameters?.retry_after)||60):60};
  }
  const ids=messages.map(m=>m.message_id);root??=ids[0];all.push(...ids);
  const saved=await db.from('instagram_publication_parts').update({state:'sent',telegram_message_ids:ids}).eq('attempt_id',claim.attempt_id).eq('part_index',i);if(saved.error)return {state:'unknown',error:'instagram_receipt_commit_uncertain',message_id:root};
 }
 return {state:'sent',message_id:root,message_ids:all};
}
// Only an already-published item receives a public site thumbnail. Source files stay private.
export async function publishInstagramSiteThumbnail(db,itemId,payload){
 let image=null;
 if(payload.instagram_mode==='poster')image=payload.graphic_url;
 else{
  const {data:job,error}=await db.from('instagram_import_jobs').select('id,actor_id,media').eq('item_id',itemId).maybeSingle();if(error||!job)throw Error('instagram_thumbnail_job_missing');
  const candidate=job.media?.find(m=>m.type==='photo'||m.thumbnail_path),path=candidate?.type==='photo'?candidate.storage_path:candidate?.thumbnail_path;
  if(path){
   if(!path.startsWith('ig/'+job.actor_id+'/'+job.id+'/')||!/^ig\/[0-9]+\/[a-f0-9-]{36}\/[0-9]+(?:-thumb)?\.(?:jpg|png|webp)$/.test(path))throw Error('instagram_thumbnail_path_invalid');
   const {data:file,error}=await db.storage.from('instagram-imports').download(path);if(error||!file||file.size>8*1024*1024)throw Error('instagram_thumbnail_unavailable');
   const dest='instagram-published/'+itemId+'.'+path.split('.').at(-1);const uploaded=await db.storage.from('radin-graphics').upload(dest,file,{contentType:file.type,upsert:true});if(uploaded.error)throw Error('instagram_thumbnail_upload_failed');
   image=db.storage.from('radin-graphics').getPublicUrl(dest).data.publicUrl;
  }
 }
 const saved=await db.from('news_items').update({image_url:image}).eq('id',itemId).eq('published',true);if(saved.error)throw Error('instagram_thumbnail_save_failed');
}
