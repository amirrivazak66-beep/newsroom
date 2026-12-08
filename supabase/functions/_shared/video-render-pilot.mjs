import {telegramVideoGeometry} from './mp4-video-geometry.mjs';
import {mp4TrackKinds} from './mp4-tracks.mjs';
const URL = 'https://newsroom-c9x7.onrender.com/v1/subtitles';
const MAX_INPUT = 20 * 1024 * 1024;
const MAX_OUTPUT = 40 * 1024 * 1024;

export async function tryRenderSubtitlePilot({job,bytes,srt,style,fetcher,env,duration}){
 if(job.state!=='rendering'||Number(job.style_revision||0)!==0||
    job.subtitle_edits || (job.render_progress?.next||0)>0 || job.render_progress?.asset ||
    bytes.length>MAX_INPUT||!(duration>0&&duration<=60)||style.position!=='bottom'||
    (style.theme&&style.theme!=='plain')||style.font!=='bold'||style.size!==32||style.opacity!==100||
    style.color.toUpperCase()!=='#FFFFFF'||style.background.toUpperCase()!=='#000000')return null;
 let token,allow;
 try{allow=env('RADIN_RENDER_SUBTITLE_PILOT_JOB')||'';token=env('RADIN_RENDER_TOKEN')||'';}catch{return null;}
 if(!/^[a-f0-9-]{36}$/i.test(allow)||job.id!==allow||!/^[!-~]{32,512}$/.test(token))return null;
 const encoded=new TextEncoder().encode(srt);
 if(!encoded.length||encoded.length>32768||srt.trim().split(/\n\s*\n/).length>48)return null;
 try{
  const header=new ArrayBuffer(4);new DataView(header).setUint32(0,encoded.length);
  const response=await fetcher(URL,{method:'POST',redirect:'error',
   headers:{authorization:'Bearer '+token,'content-type':'application/octet-stream'},
   body:new Blob([header,encoded,bytes]),signal:AbortSignal.timeout(85000)});
  const size=Number(response.headers.get('content-length'));
  if(!response.ok||response.headers.get('content-type')!=='video/mp4'||!(size>0&&size<=MAX_OUTPUT)||!response.body){
   await response.body?.cancel(); return null;
  }
  const output=new Uint8Array(size), reader=response.body.getReader();
  let at=0;
  try{
   for(;;){const {done,value}=await reader.read();if(done)break;if(at+value.length>size){await reader.cancel();return null;}output.set(value,at);at+=value.length;}
  }finally{reader.releaseLock();}
  if(at!==size)return null;
  const before=mp4TrackKinds(bytes),after=mp4TrackKinds(output);
  if(!after.video||before.audio!==after.audio)return null;
  const original=telegramVideoGeometry(bytes), rendered=telegramVideoGeometry(output);
  if(rendered.width!==original.width||rendered.height!==original.height)return null;
  return output;
 }catch{return null;}
}
