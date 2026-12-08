import {subtitleEditedContent,subtitleStyledPath} from './subtitle-style.mjs';

const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const validRevision=v=>Number.isSafeInteger(v)&&v>=0;
const unavailable=()=>Error('narration_preview_not_current');

// This adapter is read-only. Only the authenticated private bot may call it.
// Context identity is rechecked at open, quote, confirm and one-shot generation.
export function privateNarrationPreviewReader({db,authorizedActor}) {
 return async function readPreview({actor,jobId}) {
   if(typeof actor!=='string'||actor!==String(authorizedActor)||!(/^[1-9][0-9]{0,15}$/).test(actor)||!UUID.test(jobId??''))throw unavailable();
   const v=await db.from('video_persian_jobs')
     .select('id,item_id,actor_id,state,source_revision,style_revision,rendered_style_revision,output_path,output_file_id,duration,subtitle_edits,transcript,translation')
     .eq('id',jobId).eq('actor_id',actor).maybeSingle();
   const job=v.data;
   if(v.error||job?.id!==jobId||!UUID.test(job.item_id??'')||String(job.actor_id)!==actor||
      job.state!=='review'||!job.output_file_id||!validRevision(job.source_revision)||!validRevision(job.style_revision)||
      job.rendered_style_revision!==job.style_revision||job.output_path!==subtitleStyledPath(job)||
      !(Number(job.duration)>0&&Number(job.duration)<=180))throw unavailable();
   const n=await db.from('news_items')
     .select('id,telegram_chat_id,published,scheduled_at,publication_state,editorial_revision,review_status')
     .eq('id',job.item_id).eq('telegram_chat_id',actor).maybeSingle();
   const item=n.data;
   if(n.error||item?.id!==job.item_id||String(item.telegram_chat_id)!==actor||item.published!==false||
      item.scheduled_at||item.publication_state!=='idle'||item.review_status==='rejected'||
      item.editorial_revision!==job.source_revision)throw unavailable();
   const {lines,segments}=subtitleEditedContent(job);
   return {
     actor,jobId,state:'review',chatType:'private',publicationState:'idle',
     sourceRevision:job.source_revision,styleRevision:job.style_revision,renderedStyleRevision:job.rendered_style_revision,
     lines:lines.map((text,i)=>({text,startMs:Math.round(segments[i].start*1000),endMs:Math.round(segments[i].end*1000)}))
   };
 };
}
