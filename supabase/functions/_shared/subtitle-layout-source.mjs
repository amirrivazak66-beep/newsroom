import {subtitleStyledPath} from './subtitle-style.mjs';
import {subtitleOutputPath} from './video-layout.mjs';
export async function cleanSubtitleVideo(db,item,source){
 const direct=item.video_file_id===source&&/^[a-f0-9-]{36}$/i.test(String(item.telegram_subtitle_job_id||''));const m=direct?{subtitle_job_id:item.telegram_subtitle_job_id}:item.instagram_media?.find(m=>m.type==='video'&&m.file_id===source&&/^[a-f0-9-]{36}$/i.test(String(m.subtitle_job_id||'')));if(!m)return null;
 const r=await db.from('video_persian_jobs').select('id,item_id,actor_id,state,output_path,style_revision').eq('id',m.subtitle_job_id).eq('item_id',item.id).eq('actor_id',item.telegram_chat_id).maybeSingle();
 const job=r.data;if(r.error||!job||!['review','applied'].includes(job.state))throw Error('watermark_subtitle_source_unavailable');
 const current=subtitleStyledPath(job),legacy='subtitles/'+job.id+'/persian.mp4';
 const goldline='subtitles/'+job.id+'/goldline-v1.mp4';
 const isGoldline=job.style_revision===0&&job.output_path===goldline;
 if(!isGoldline&&![current,legacy].includes(job.output_path))throw Error('watermark_subtitle_source_invalid');
 const bucket=db.storage.from('instagram-imports');let path=isGoldline?goldline:current,file=await bucket.download(path);
 if(!isGoldline&&!file.data&&job.output_path!==current&&!(job.style_revision>0)){path=legacy;file=await bucket.download(legacy);}
 if(file.error||!file.data||file.data.size>20*1024*1024)throw Error('watermark_subtitle_source_unavailable');
 return {jobId:job.id,identity:'subtitle:'+job.id+':'+path,response:new Response(file.data,{headers:{'content-type':'video/mp4'}})};
}
