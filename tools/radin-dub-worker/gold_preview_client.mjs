// Keep explicit user-selected styles separate; revision 0 is Radin GoldLine.
export const goldPreviewDefault = job => !job?.subtitle_style?.theme || job.subtitle_style.theme === 'studio';
export const goldPreviewPath = (id,revision=0) => {
 if (!/^[a-f0-9-]{36}$/i.test(id)) throw Error('subtitle_job_invalid');
 if(!Number.isSafeInteger(revision)||revision<0)throw Error('subtitle_revision_invalid');
 return 'subtitles/'+id+(revision?'/goldline-style-'+revision+'.mp4':'/goldline-v1.mp4');
};
export async function renderGoldPreview(bytes,srt,{fetcher=fetch,env=k=>Deno.env.get(k),readBounded,trackKinds}={}){
 const token=env('RADIN_RENDER_TOKEN')||env('RADIN_RENDER_PILOT_TOKEN')||env('RENDER_PILOT_TOKEN')||env('RADIN_SUBTITLE_RENDER_TOKEN');
 if(!token)throw Error('gold_preview_unavailable');
 const text=new TextEncoder().encode(srt),prefix=new ArrayBuffer(4);
 if(!text.length||text.length>32768||bytes.length>20*1024*1024)throw Error('gold_preview_input_limit');
 new DataView(prefix).setUint32(0,text.length);
 const packet=new Blob([prefix,text,bytes]);
 const response=await fetcher('https://newsroom-c9x7.onrender.com/v1/studio-subtitles',{method:'POST',
  headers:{authorization:'Bearer '+token,'content-type':'application/octet-stream','content-length':String(packet.size)},body:packet,redirect:'error',signal:AbortSignal.timeout(140000)});
 if([429,503,504].includes(response.status))throw Error('gold_preview_temporary');
 if(!response.ok||response.headers.get('content-type')!=='video/mp4')throw Error('gold_preview_render_failed');
 const out=await readBounded(response,40*1024*1024),tracks=trackKinds(out);
 if(!tracks.video||!tracks.audio)throw Error('gold_preview_output_invalid');
 return out;
}
