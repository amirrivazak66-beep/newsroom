import {isPersianTranscript,persianSubtitleAllowed} from './subtitle-access-policy.mjs';
import {subtitleStyle,subtitleEditedContent,subtitleStyledPath} from './subtitle-style.mjs';
import {persianSrt,renderPersianCloud} from './video-persian-render.mjs';
import {subtitleOutputPath} from './video-layout.mjs';
import {mp4TrackKinds} from './mp4-tracks.mjs';
export async function renderOnlyVideoLayout(db,id,staff,{render=renderPersianCloud}={}){
 if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('layout_invalid_job');
 const r=await db.from('video_persian_jobs').select('*').eq('id',id).maybeSingle(),job=r.data;
 if(r.error||!job||!staff.includes(String(job.actor_id))||!['review','applied'].includes(job.state)||!job.transcript||!job.translation)throw Error('layout_job_unavailable');
 if(isPersianTranscript(job.transcript)&&!(await persianSubtitleAllowed(db,job.actor_id)))throw Error('layout_persian_manager_only');
 const n=await db.from('news_items').select('id,telegram_chat_id,instagram_media,telegram_subtitle_job_id').eq('id',job.item_id).eq('telegram_chat_id',job.actor_id).maybeSingle();
 if(n.error||!n.data||(job.source_kind==='telegram'?n.data.telegram_subtitle_job_id!==job.id:n.data.instagram_media?.[job.media_index]?.subtitle_job_id!==job.id))throw Error('layout_source_changed');
 const path=subtitleStyledPath(job),bucket=db.storage.from('instagram-imports');let file=await bucket.download(path);
 if(!file.data){if(job.source_kind==='telegram'?job.source_path!=='tg/'+job.actor_id+'/'+job.id+'/source.mp4':!job.source_path.startsWith('ig/'+job.actor_id+'/'))throw Error('layout_source_invalid');const source=await bucket.download(job.source_path);if(source.error||!source.data||source.data.size>20*1024*1024)throw Error('layout_source_unavailable');const output=await render(new Uint8Array(await source.data.arrayBuffer()),persianSrt(subtitleEditedContent(job).segments,subtitleEditedContent(job).lines),job.id,{style:subtitleStyle(job.subtitle_style||{}),revision:job.style_revision||0});const stored=await bucket.upload(path,output,{contentType:'video/mp4',upsert:false});if(stored.error)throw Error('layout_render_receipt_uncertain');file={data:new Blob([output])};}
 const bytes=new Uint8Array(await file.data.arrayBuffer());if(!mp4TrackKinds(bytes).audio)throw Error('layout_audio_missing');
 const signed=await bucket.createSignedUrl(path,3600);if(signed.error)throw Error('layout_result_unavailable');return {ok:true,preview_only:true,path,url:signed.data?.signedUrl,bytes:bytes.length};
}
