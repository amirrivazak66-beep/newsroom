import {subtitleStyle} from './subtitle-style.mjs';
import {VIDEO_LAYOUT,subtitleLayerPlacement} from './video-layout.mjs';
import {cloudSignature,wmBoundedBytes} from './media-watermark.mjs';
import {mp4TrackKinds} from './mp4-tracks.mjs';
export function persianSrt(segments,lines){
 if(!Array.isArray(segments)||segments.length!==lines?.length||segments.length>160)throw Error('subtitle_segments_invalid');
 const time=n=>{const ms=Math.round(n*1000),h=Math.floor(ms/3600000),m=Math.floor(ms/60000)%60,s=Math.floor(ms/1000)%60;return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0');};
 return segments.map((s,i)=>{if(!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<0||s.end<=s.start||s.end>181||typeof lines[i]!=='string'||!lines[i].trim()||lines[i].length>300||/[<>\u0000-\u0008]/.test(lines[i]))throw Error('subtitle_segments_invalid');return (i+1)+'\n'+time(s.start)+' --> '+time(s.end)+'\n'+lines[i].trim()+'\n';}).join('\n');
}
export function subtitleCues(srt){
 const seconds=t=>{const m=t.match(/^(\d{2}):(\d{2}):(\d{2}),(\d{3})$/);if(!m)throw Error('subtitle_time_invalid');return Number(m[1])*3600+Number(m[2])*60+Number(m[3])+Number(m[4])/1000;};
 return srt.trim().split(/\n\s*\n/).map(block=>{const parts=block.split('\n'),times=parts[1]?.split(' --> ');if(times?.length!==2)throw Error('subtitle_time_invalid');return {start:seconds(times[0]),end:seconds(times[1]),text:parts.slice(2).join(' ').trim()};});
}
export function subtitleSvg(text,fontSize=32,style={}){
 const appearance=subtitleStyle(style);const words=String(text).trim().split(/\s+/);let lines=[words.join(' ')];if(lines[0].length>48){let split=1,score=Infinity;for(let i=1;i<words.length;i++){const left=words.slice(0,i).join(' '),right=words.slice(i).join(' '),candidate=Math.max(left.length,right.length);if(candidate<score){score=candidate;split=i;}}lines=[words.slice(0,split).join(' '),words.slice(split).join(' ')];}const explicit=String(text).trim().split(/\n+/).map(s=>s.trim());if(explicit.length===2)lines=explicit;if(lines.length>VIDEO_LAYOUT.subtitles.maxLines||lines.some(s=>s.length>120))throw Error('subtitle_line_too_long');
 if(appearance.theme&&appearance.theme!=='plain')return subtitleCardSvg(lines,fontSize,appearance);
 const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');const height=320;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="'+height+'"><rect width="1024" height="'+height+'" rx="8" fill="'+appearance.background+'" fill-opacity="'+appearance.opacity/100+'"/>'+lines.map((l,i)=>'<text x="512" y="'+((lines.length===1?184:126)+i*90)+'" font-family="Vazirmatn" font-size="'+fontSize+'" font-weight="'+(appearance.font==='bold'?700:400)+'" fill="'+appearance.color+'" text-anchor="middle" direction="rtl" unicode-bidi="plaintext">'+esc(l)+'</text>').join('')+'</svg>';
}
export function subtitleCardSvg(lines,fontSize,style){
 const accent={gold:'#FFD43B',red:'#E61E32',blue:'#46E7FF',light:'#C79916'}[style.theme],height=320;
 const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const border=style.theme==='blue'?accent:style.theme==='gold'?'#747D8C':style.background;
 const edge=style.theme==='blue'?'<rect x="5" y="5" width="1014" height="310" rx="54" fill="none" stroke="'+accent+'" stroke-opacity=".2" stroke-width="10"/>':'';
 const band=style.theme==='red'&&lines.length>1?'<rect x="28" y="178" width="946" height="110" rx="22" fill="#A90C1B"/>':'';
 const side=style.theme==='gold'?'<defs><clipPath id="card-edge"><rect x="3" y="3" width="1018" height="314" rx="54"/></clipPath></defs><rect x="1002" y="3" width="22" height="314" fill="'+accent+'" clip-path="url(#card-edge)"/>':style.theme==='blue'?'':'<rect x="990" y="30" width="16" height="260" rx="8" fill="'+accent+'"/>';
 const text=lines.map((l,i)=>{const words=l.split(/\s+/),count=style.theme==='gold'?2:1,highlight=i===1&&['gold','blue'].includes(style.theme);const body=highlight?'<tspan fill="'+accent+'">'+esc(words.slice(0,count).join(' '))+'</tspan> '+esc(words.slice(count).join(' '))+'&#x200F;':esc(l);return '<text x="504" y="'+((lines.length===1?190:128)+i*120)+'" font-family="Vazirmatn" font-size="'+fontSize+'" font-weight="'+(style.font==='bold'?700:400)+'" fill="'+style.color+'" text-anchor="middle" direction="rtl" unicode-bidi="plaintext">'+body+'</text>';}).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="320"><rect x="3" y="3" width="1018" height="314" rx="54" fill="'+style.background+'" fill-opacity="1" stroke="'+border+'" stroke-width="2"/>'+edge+band+side+text+'</svg>';
}
export function fittedSubtitleSvg(text,size,style,Resvg,font){
 const config={font:{fontBuffers:[font],defaultFontFamily:'Vazirmatn',loadSystemFonts:false}};
 for(let fs=size;fs>=18;fs-=2){
  const svg=subtitleSvg(text,fs,style),measure=new Resvg(svg.replace(/<rect\b[^>]*\/>/g,''),config);const box=measure.getBBox();measure.free?.();
  if(!box||box.width>1180)continue;const scale=Math.min(1,920/Math.max(1,box.width));
  return scale<1?svg.replace(/(<text\b[\s\S]*<\/text>)/,'<g transform="translate(504 0) scale('+scale.toFixed(5)+' 1) translate(-504 0)">$1</g>'):svg;
 }
 throw Error('subtitle_text_overflow');
}
export function subtitleTimedLayer(pid,c,appearance){
 // Still-image fade can use the base-video clock and hide later cues entirely.
 const frameFit=',c_fit,h_0.28';
 const effect='';
 return 'l_authenticated:'+pid.replaceAll('/',':')+',fl_relative,w_'+VIDEO_LAYOUT.subtitles.width.toFixed(2)+frameFit+'/'+effect+(appearance.position==='middle'?'fl_layer_apply,g_center,so_'+c.start.toFixed(3)+',eo_'+c.end.toFixed(3):subtitleLayerPlacement(c.start,c.end));
}
let renderAssets;
async function subtitleAssets(fetcher){
 if(!renderAssets)renderAssets=(async()=>{const {Resvg,initWasm}=await import('npm:@resvg/resvg-wasm@2.6.2');const r=await fetcher('https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm',{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('subtitle_renderer_unavailable');await initWasm(await r.arrayBuffer());const f=await fetcher('https://unpkg.com/vazirmatn@33.0.3/fonts/ttf/Vazirmatn-Bold.ttf',{signal:AbortSignal.timeout(15000)});if(!f.ok)throw Error('subtitle_font_unavailable');const regular=await fetcher('https://unpkg.com/vazirmatn@33.0.3/fonts/ttf/Vazirmatn-Regular.ttf',{signal:AbortSignal.timeout(15000)});if(!regular.ok)throw Error('subtitle_font_unavailable');return {font:new Uint8Array(await f.arrayBuffer()),regular:new Uint8Array(await regular.arrayBuffer()),Resvg};})().catch(e=>{renderAssets=null;throw e;});return renderAssets;
}
export async function renderPersianCloud(bytes,srt,id,{fetcher=fetch,env=k=>Deno.env.get(k),style={},revision=0,progress={},batchSize=0,assetsLoader=subtitleAssets}={}){
 const cloud=env('CLOUDINARY_CLOUD_NAME')||'',key=env('CLOUDINARY_API_KEY')||'',secret=env('CLOUDINARY_API_SECRET')||'';
 if(!/^[a-z0-9_-]+$/i.test(cloud)||!/^\d+$/.test(key)||!secret||!/^[a-f0-9-]{36}$/.test(id))throw Error('subtitle_processor_unavailable');
 const appearance=subtitleStyle(style);if(!Number.isInteger(revision)||revision<0||revision>10000)throw Error('subtitle_style_invalid');const assetKey=revision>0?'style'+revision:'v4';const cues=subtitleCues(srt);if(!cues.length||cues.length>160)throw Error('subtitle_segments_invalid');
 const usage=await fetcher('https://api.cloudinary.com/v1_1/'+cloud+'/usage',{headers:{authorization:'Basic '+btoa(key+':'+secret)},redirect:'error',signal:AbortSignal.timeout(10000)});if(!usage.ok)throw Error('subtitle_quota_unavailable');const q=await usage.json();if(!Number.isFinite(q.credits?.usage)||!Number.isFinite(q.credits?.limit)||q.credits.limit<=0||q.credits.usage>=q.credits.limit*.8)throw Error('subtitle_quota_limit');
 const upload=async(data,type,publicId,transformation)=>{const p={public_id:publicId,timestamp:Math.floor(Date.now()/1000),overwrite:'false',type:'authenticated',...(transformation?{transformation}:{})};const form=new FormData();for(const [k,v]of Object.entries(p))form.append(k,String(v));form.append('api_key',key);form.append('signature_algorithm','sha256');form.append('signature',await cloudSignature(p,secret));form.append('file',new Blob([data]),type==='image'?'caption.png':'source.mp4');const r=await fetcher('https://api.cloudinary.com/v1_1/'+cloud+'/'+type+'/upload',{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(type==='image'?30000:90000)}),out=await r.json();if(!r.ok||out.error||!out.public_id)throw Error('subtitle_cloud_upload_failed:'+String(out.error?.message||r.status).slice(0,160));return out;};
 if(!Number.isInteger(batchSize)||batchSize<0||batchSize>8)throw Error('subtitle_batch_invalid');const next=progress.revision===revision?progress.next||0:0;if(!Number.isInteger(next)||next<0||next>cues.length)throw Error('subtitle_progress_invalid');const stop=batchSize?Math.min(next+batchSize,cues.length):cues.length;
 const assets=next<stop?await assetsLoader(fetcher):null,Resvg=assets?.Resvg,font=assets?(appearance.font==='regular'?assets.regular:assets.font):null;const layers=[];
 for(let i=next;i<stop;i++){const c=cues[i];if(c.start<0||c.end<=c.start||c.end>181)throw Error('subtitle_time_invalid');const fitted=fittedSubtitleSvg(c.text,appearance.size,appearance,Resvg,font),raster=new Resvg(fitted,{font:{fontBuffers:[font],defaultFontFamily:'Vazirmatn',loadSystemFonts:false}}),rendered=raster.render(),png=rendered.asPng();rendered.free();raster.free();const pid='newsroom/subtitles/'+assetKey+'/'+id+'/cue_'+i;await upload(png,'image',pid);layers.push(subtitleTimedLayer(pid,c,appearance));}
 if(batchSize&&next<stop||stop<cues.length)return {pending:true,progress:{revision,next:stop}};
 // Rebuild every timed layer from confirmed cue identities, including earlier batches.
 layers.length=0;for(let i=0;i<cues.length;i++){const c=cues[i],pid='newsroom/subtitles/'+assetKey+'/'+id+'/cue_'+i;layers.push(subtitleTimedLayer(pid,c,appearance));}
 const expectedId='newsroom/subtitled/'+assetKey+'/'+id;
 let asset=progress.revision===revision?progress.asset:null;
 if(asset&&(asset.public_id!==expectedId||asset.format!=='mp4'||!Number.isSafeInteger(asset.version)||asset.version<=0))throw Error('subtitle_asset_receipt_invalid');
 if(!asset){asset=await upload(bytes,'video',expectedId,layers.join('/')+'/f_mp4,vc_h264,ac_aac');if(asset.public_id!==expectedId||asset.format!=='mp4'||!Number.isSafeInteger(asset.version)||asset.version<=0)throw Error('subtitle_asset_receipt_invalid');if(batchSize)return {pending:true,progress:{revision,next:cues.length,asset:{public_id:asset.public_id,version:asset.version,format:asset.format}}};}
 const suffix='v'+asset.version+'/'+asset.public_id+'.'+asset.format;const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(suffix+secret)));let binary='';for(const b of hash)binary+=String.fromCharCode(b);const sig=btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').slice(0,8);
 const output=await wmBoundedBytes(await fetcher('https://res.cloudinary.com/'+cloud+'/video/authenticated/s--'+sig+'--/'+suffix,{redirect:'error',signal:AbortSignal.timeout(30000)}),40*1024*1024);if(!mp4TrackKinds(output).video||(mp4TrackKinds(bytes).audio&&!mp4TrackKinds(output).audio))throw Error('subtitle_output_audio_missing');return output;
}
