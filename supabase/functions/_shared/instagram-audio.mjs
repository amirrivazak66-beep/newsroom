import {instagramCdnUrl} from './instagram-media.mjs';
import {publicSourceFetch,limitedBody} from './public-fetch.ts';
import {cloudSignature,wmBoundedBytes} from './media-watermark.mjs';

import {mp4TrackKinds} from './mp4-tracks.mjs';
export {mp4TrackKinds} from './mp4-tracks.mjs';

export async function prepareInstagramVideo(db,job,media,index,bytes,{fetcher=fetch,download=publicSourceFetch,env=k=>Deno.env.get(k)}={}){
 const tracks=mp4TrackKinds(bytes);if(!tracks.video)throw Error('instagram_video_track_missing');
 if(tracks.audio)return {bytes,audio_status:'embedded'};
 if(!media.audio_url)return {bytes,audio_status:'source_silent'};
 const source=instagramCdnUrl(media.url),audioUrl=instagramCdnUrl(media.audio_url);
 const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source+'\n'+audioUrl)))].map(n=>n.toString(16).padStart(2,'0')).join('');
 const path='ig/'+job.actor_id+'/'+job.id+'/'+index+'-audio-v1-'+digest.slice(0,16)+'.mp4';
 const storage=db.storage.from('instagram-imports');const cached=await storage.download(path);
 if(cached.data){const data=new Uint8Array(await cached.data.arrayBuffer());const t=mp4TrackKinds(data);if(data.length<=40*1024*1024&&t.video&&t.audio)return {bytes:data,audio_status:'merged',audio_storage_path:path};}
 const cloud=env('CLOUDINARY_CLOUD_NAME')||'',api=env('CLOUDINARY_API_KEY')||'',secret=env('CLOUDINARY_API_SECRET')||'';
 if(!/^[a-z0-9_-]+$/i.test(cloud)||!/^\d+$/.test(api)||!secret)throw Error('instagram_audio_processor_unavailable');
 const quota=await fetcher('https://api.cloudinary.com/v1_1/'+cloud+'/usage',{headers:{authorization:'Basic '+btoa(api+':'+secret)},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!quota.ok)throw Error('instagram_audio_quota_unavailable');const usage=await quota.json(),used=Number(usage.credits?.usage),limit=Number(usage.credits?.limit);
 if(!Number.isFinite(used)||!Number.isFinite(limit)||limit<=0)throw Error('instagram_audio_quota_unavailable');if(used>=limit*.8)throw Error('instagram_audio_quota_limit');
 const audioResponse=await download(audioUrl,{redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!audioResponse.ok||audioResponse.redirected)throw Error('instagram_audio_download_failed');
 const audio=await limitedBody(audioResponse,8*1024*1024);if(!mp4TrackKinds(audio).audio)throw Error('instagram_audio_track_missing');
 const upload=async(data,id,transformation)=>{
  const params={public_id:id,timestamp:Math.floor(Date.now()/1000),overwrite:'false',type:'authenticated',...(transformation?{transformation}:{})};
  const form=new FormData();for(const [k,v]of Object.entries(params))form.append(k,String(v));form.append('api_key',api);form.append('signature_algorithm','sha256');form.append('signature',await cloudSignature(params,secret));form.append('file',new Blob([data],{type:'video/mp4'}),'media.mp4');
  const r=await fetcher('https://api.cloudinary.com/v1_1/'+cloud+'/video/upload',{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(65000)});const out=await r.json();
  if(!r.ok||out.error||out.public_id!==id||!Number.isInteger(out.version)||!['mp4','m4a'].includes(out.format))throw Error('instagram_audio_merge_failed');return out;
 };
 const audioId='newsroom/ig-audio/'+digest;await upload(audio,audioId);
 const combined=await upload(bytes,'newsroom/ig-mux-v1/'+digest,'l_audio:authenticated:'+audioId.replaceAll('/',':')+'/fl_layer_apply/f_mp4,vc_h264,ac_aac');
 if(!Number.isFinite(combined.duration)||combined.duration<=0||combined.duration>180)throw Error('instagram_audio_duration_limit');
 const suffix='v'+combined.version+'/'+combined.public_id+'.'+combined.format;
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(suffix+secret)));let binary='';for(const b of hash)binary+=String.fromCharCode(b);const signature=btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').slice(0,8);
 const result=await wmBoundedBytes(await fetcher('https://res.cloudinary.com/'+cloud+'/video/authenticated/s--'+signature+'--/'+suffix,{redirect:'error',signal:AbortSignal.timeout(25000)}),40*1024*1024);
 const verified=mp4TrackKinds(result);if(!verified.video||!verified.audio)throw Error('instagram_audio_merge_unverified');
 const saved=await storage.upload(path,result,{contentType:'video/mp4',upsert:true});if(saved.error)throw Error('instagram_audio_storage_failed');
 return {bytes:result,audio_status:'merged',audio_storage_path:path};
}
