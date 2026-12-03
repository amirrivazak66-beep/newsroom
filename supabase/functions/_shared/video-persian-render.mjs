import {VIDEO_LAYOUT,subtitleLayerPlacement} from './video-layout.mjs';
import {cloudSignature,wmBoundedBytes} from './media-watermark.mjs';
import {mp4TrackKinds} from './mp4-tracks.mjs';
export function persianSrt(segments,lines){
 if(!Array.isArray(segments)||segments.length!==lines?.length||segments.length>80)throw Error('subtitle_segments_invalid');
 const time=n=>{const ms=Math.round(n*1000),h=Math.floor(ms/3600000),m=Math.floor(ms/60000)%60,s=Math.floor(ms/1000)%60;return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0');};
 return segments.map((s,i)=>{if(!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<0||s.end<=s.start||s.end>91||typeof lines[i]!=='string'||!lines[i].trim()||lines[i].length>300||/[<>\u0000-\u0008]/.test(lines[i]))throw Error('subtitle_segments_invalid');return (i+1)+'\n'+time(s.start)+' --> '+time(s.end)+'\n'+lines[i].trim()+'\n';}).join('\n');
}
export function subtitleCues(srt){
 const seconds=t=>{const m=t.match(/^(\d{2}):(\d{2}):(\d{2}),(\d{3})$/);if(!m)throw Error('subtitle_time_invalid');return Number(m[1])*3600+Number(m[2])*60+Number(m[3])+Number(m[4])/1000;};
 return srt.trim().split(/\n\s*\n/).map(block=>{const parts=block.split('\n'),times=parts[1]?.split(' --> ');if(times?.length!==2)throw Error('subtitle_time_invalid');return {start:seconds(times[0]),end:seconds(times[1]),text:parts.slice(2).join(' ').trim()};});
}
export function subtitleSvg(text,fontSize=32){
 const words=String(text).trim().split(/\s+/);let lines=[words.join(' ')];if(lines[0].length>48){let split=1,score=Infinity;for(let i=1;i<words.length;i++){const left=words.slice(0,i).join(' '),right=words.slice(i).join(' '),candidate=Math.max(left.length,right.length);if(candidate<score){score=candidate;split=i;}}lines=[words.slice(0,split).join(' '),words.slice(split).join(' ')];}if(lines.length>VIDEO_LAYOUT.subtitles.maxLines||lines.some(s=>s.length>120))throw Error('subtitle_line_too_long');
 const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');const height=lines.length*76+30;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="'+height+'"><rect width="1024" height="'+height+'" rx="8" fill="black" fill-opacity="0.65"/>'+lines.map((l,i)=>'<text x="512" y="'+(65+i*76)+'" font-family="Vazirmatn" font-size="'+fontSize+'" font-weight="700" fill="white" text-anchor="middle" direction="rtl" unicode-bidi="plaintext">'+esc(l)+'</text>').join('')+'</svg>';
}
let renderAssets;
async function subtitleAssets(fetcher){
 if(!renderAssets)renderAssets=(async()=>{const {Resvg,initWasm}=await import('npm:@resvg/resvg-wasm@2.6.2');const r=await fetcher('https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm',{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('subtitle_renderer_unavailable');await initWasm(await r.arrayBuffer());const f=await fetcher('https://unpkg.com/vazirmatn@33.0.3/fonts/ttf/Vazirmatn-Bold.ttf',{signal:AbortSignal.timeout(15000)});if(!f.ok)throw Error('subtitle_font_unavailable');return {font:new Uint8Array(await f.arrayBuffer()),Resvg};})().catch(e=>{renderAssets=null;throw e;});return renderAssets;
}
export async function renderPersianCloud(bytes,srt,id,{fetcher=fetch,env=k=>Deno.env.get(k)}={}){
 const cloud=env('CLOUDINARY_CLOUD_NAME')||'',key=env('CLOUDINARY_API_KEY')||'',secret=env('CLOUDINARY_API_SECRET')||'';
 if(!/^[a-z0-9_-]+$/i.test(cloud)||!/^\d+$/.test(key)||!secret||!/^[a-f0-9-]{36}$/.test(id))throw Error('subtitle_processor_unavailable');
 const cues=subtitleCues(srt);if(!cues.length||cues.length>80)throw Error('subtitle_segments_invalid');
 const usage=await fetcher('https://api.cloudinary.com/v1_1/'+cloud+'/usage',{headers:{authorization:'Basic '+btoa(key+':'+secret)},redirect:'error',signal:AbortSignal.timeout(10000)});if(!usage.ok)throw Error('subtitle_quota_unavailable');const q=await usage.json();if(!Number.isFinite(q.credits?.usage)||!Number.isFinite(q.credits?.limit)||q.credits.limit<=0||q.credits.usage>=q.credits.limit*.8)throw Error('subtitle_quota_limit');
 const upload=async(data,type,publicId,transformation)=>{const p={public_id:publicId,timestamp:Math.floor(Date.now()/1000),overwrite:'false',type:'authenticated',...(transformation?{transformation}:{})};const form=new FormData();for(const [k,v]of Object.entries(p))form.append(k,String(v));form.append('api_key',key);form.append('signature_algorithm','sha256');form.append('signature',await cloudSignature(p,secret));form.append('file',new Blob([data]),type==='image'?'caption.png':'source.mp4');const r=await fetcher('https://api.cloudinary.com/v1_1/'+cloud+'/'+type+'/upload',{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(90000)}),out=await r.json();if(!r.ok||out.error||!out.public_id)throw Error('subtitle_cloud_upload_failed:'+String(out.error?.message||r.status).slice(0,160));return out;};
 const {font,Resvg}=await subtitleAssets(fetcher);const layers=[];
 for(let i=0;i<cues.length;i++){const c=cues[i];if(c.start<0||c.end<=c.start||c.end>91)throw Error('subtitle_time_invalid');let png=null;for(let fs=32;fs>=22;fs-=2){const raster=new Resvg(subtitleSvg(c.text,fs),{font:{fontBuffers:[font],defaultFontFamily:'Vazirmatn',loadSystemFonts:false}});const bounds=raster.getBBox();if(!bounds||bounds.x<0||bounds.x+bounds.width>1025){raster.free();continue;}const rendered=raster.render();png=rendered.asPng();rendered.free();raster.free();break;}if(!png)throw Error('subtitle_text_overflow');const pid='newsroom/subtitles/v4/'+id+'/cue_'+i;await upload(png,'image',pid);layers.push('l_authenticated:'+pid.replaceAll('/',':')+',fl_relative,w_'+VIDEO_LAYOUT.subtitles.width.toFixed(2)+'/'+subtitleLayerPlacement(c.start,c.end));}
 const asset=await upload(bytes,'video','newsroom/subtitled/v4/'+id,layers.join('/')+'/f_mp4,vc_h264,ac_aac');
 const suffix='v'+asset.version+'/'+asset.public_id+'.'+asset.format;const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(suffix+secret)));let binary='';for(const b of hash)binary+=String.fromCharCode(b);const sig=btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').slice(0,8);
 const output=await wmBoundedBytes(await fetcher('https://res.cloudinary.com/'+cloud+'/video/authenticated/s--'+sig+'--/'+suffix,{redirect:'error',signal:AbortSignal.timeout(30000)}),40*1024*1024);if(!mp4TrackKinds(output).video||(mp4TrackKinds(bytes).audio&&!mp4TrackKinds(output).audio))throw Error('subtitle_output_audio_missing');return output;
}
