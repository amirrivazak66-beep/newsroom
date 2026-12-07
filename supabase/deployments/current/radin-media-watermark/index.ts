// Private resend from an existing output only. Never clears a publication lock or invokes AI.
async function previewStoredSubtitleGeometry({db,jobId,staffIds,base,send}){
 if(!/^[a-f0-9-]{36}$/i.test(jobId||''))throw Error('geometry_job_invalid');
 const j=await db.from('video_persian_jobs').select('id,item_id,actor_id,state,style_revision,translation').eq('id',jobId).maybeSingle(),job=j.data;
 if(j.error||!job||!['review','applied'].includes(job.state)||!staffIds.map(String).includes(String(job.actor_id)))throw Error('geometry_job_unavailable');
 const n=await db.from('news_items').select('id,telegram_chat_id,graphic_image_url,instagram_media,telegram_subtitle_job_id').eq('id',job.item_id).eq('telegram_chat_id',job.actor_id).maybeSingle(),item=n.data;
 if(n.error||!item||!(item.telegram_subtitle_job_id===jobId||item.instagram_media?.some(m=>m.subtitle_job_id===jobId)))throw Error('geometry_source_changed');
 const cover=item.graphic_image_url;if(typeof cover!=='string'||!cover.startsWith(base+'/storage/v1/object/public/radin-graphics/')||cover.length>4096)throw Error('geometry_cover_unavailable');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('private-geometry-v1|'+jobId+'|'+job.style_revision+'|'+cover));const hash=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
 const prior=await db.from('media_watermark_jobs').select('state,result').eq('source_hash',hash).maybeSingle();if(prior.error)throw Error('geometry_cache_unavailable');if(prior.data){if(prior.data.state==='ready')return {ok:true,reused:true,...prior.data.result};throw Error('geometry_preview_requires_review');}
 const f=await db.storage.from('instagram-imports').download('subtitles/'+jobId+'/watermark-layout-v2.mp4');if(f.error||!f.data||f.data.size>40*1024*1024)throw Error('geometry_output_unavailable');const bytes=new Uint8Array(await f.data.arrayBuffer()),geometry=telegramVideoGeometry(bytes);
 const claim=await db.from('media_watermark_jobs').insert({source_hash:hash,item_id:job.item_id,kind:'video',state:'processing'});if(claim.error)throw Error('geometry_preview_pending');
 let external=false;try{
  const form=new FormData();for(const [k,v]of Object.entries({chat_id:job.actor_id,...geometry,cover,supports_streaming:true,disable_notification:true,caption:'🎬 نسخهٔ بازفرستاده‌شده با ابعاد صحیح و کاور — پیش‌نمایش خصوصی؛ در کانال منتشر نشده است.\n\n'+String(job.translation?.headline_fa||'').slice(0,120)}))form.append(k,String(v));form.append('video',new Blob([bytes],{type:'video/mp4'}),'corrected-video.mp4');
  external=true;const receipt=await send(form);if(!receipt?.ok||!receipt.result?.video?.file_id||!Number.isSafeInteger(receipt.result?.message_id))throw Error('geometry_private_send_uncertain');assertTelegramVideoGeometry(receipt.result.video,geometry);
  const result={preview_id:receipt.result.message_id,file_id:receipt.result.video.file_id,...geometry,cover:true,preview_only:true};const saved=await db.from('media_watermark_jobs').update({state:'ready',result,updated_at:new Date().toISOString()}).eq('source_hash',hash).eq('state','processing');if(saved.error)throw Error('geometry_receipt_uncertain');return {ok:true,...result};
 }catch(e){await db.from('media_watermark_jobs').update({state:external?'unknown':'failed',error_code:/^\w+$/.test(e.message)?e.message:'geometry_preview_failed',updated_at:new Date().toISOString()}).eq('source_hash',hash).eq('state','processing');throw e;}
}
// Read video geometry from bounded ISO BMFF boxes, never from media sample strings.
function mp4VideoGeometry(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),tag=at=>String.fromCharCode(...bytes.subarray(at,at+4));
 const boxes=(start,end)=>{const out=[];for(let at=start;at+8<=end;){let size=v.getUint32(at),h=8;if(size===1){if(at+16>end)throw Error('video_geometry_invalid');size=v.getUint32(at+8)*4294967296+v.getUint32(at+12);h=16;}if(size===0)size=end-at;if(!Number.isSafeInteger(size)||size<h||at+size>end)throw Error('video_geometry_invalid');out.push({type:tag(at+4),start:at+h,end:at+size});at+=size;}return out;};
 const child=(b,t)=>boxes(b.start,b.end).find(b=>b.type===t),moov=boxes(0,bytes.length).find(b=>b.type==='moov');if(!moov)throw Error('video_geometry_missing');
 for(const trak of boxes(moov.start,moov.end).filter(b=>b.type==='trak')){
  const mdia=child(trak,'mdia'),hdlr=mdia&&child(mdia,'hdlr');if(!hdlr||hdlr.start+12>hdlr.end||tag(hdlr.start+8)!=='vide')continue;
  const tkhd=child(trak,'tkhd');if(!tkhd)throw Error('video_geometry_missing');const offset=bytes[tkhd.start]===1?88:bytes[tkhd.start]===0?76:-1;if(offset<0||tkhd.start+offset+8>tkhd.end)throw Error('video_geometry_invalid');
  const w=v.getUint32(tkhd.start+offset)/65536,h=v.getUint32(tkhd.start+offset+4)/65536;
  const matrix=tkhd.start+offset-36,a=v.getInt32(matrix)/65536,b=v.getInt32(matrix+4)/65536,c=v.getInt32(matrix+12)/65536,d=v.getInt32(matrix+16)/65536;
  const width=Math.round(Math.abs(a)*w+Math.abs(c)*h),height=Math.round(Math.abs(b)*w+Math.abs(d)*h);
  const minf=child(mdia,'minf'),stbl=minf&&child(minf,'stbl'),stsd=stbl&&child(stbl,'stsd');let codedWidth=null,codedHeight=null,sar=null;
  if(stsd&&stsd.start+8<=stsd.end){const entry=boxes(stsd.start+8,stsd.end)[0];if(entry&&entry.start+78<=entry.end){codedWidth=v.getUint16(entry.start+24);codedHeight=v.getUint16(entry.start+26);const pasp=boxes(entry.start+78,entry.end).find(b=>b.type==='pasp');if(pasp&&pasp.start+8<=pasp.end)sar=[v.getUint32(pasp.start),v.getUint32(pasp.start+4)];}}
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>16384||height>16384)throw Error('video_geometry_invalid');return {width,height,codedWidth,codedHeight,sar};
 }throw Error('video_geometry_missing');
}
function telegramVideoGeometry(bytes){const {width,height}=mp4VideoGeometry(bytes);return {width,height};}
// A Telegram resize is acceptable; a changed aspect ratio is not.
function assertTelegramVideoGeometry(video,expected){
 if(!Number.isSafeInteger(video?.width)||!Number.isSafeInteger(video?.height)||video.width<1||video.height<1||Math.abs(video.width*expected.height/(video.height*expected.width)-1)>.01)throw Error('video_telegram_geometry_mismatch');
}

const SUBTITLE_STYLE_DEFAULT=Object.freeze({color:'#FFFFFF',background:'#000000',opacity:65,size:32,font:'bold',position:'bottom'});
function subtitleStyle(input={}){
 const s={...SUBTITLE_STYLE_DEFAULT,...input};
 if(Object.keys(s).some(k=>!Object.hasOwn(SUBTITLE_STYLE_DEFAULT,k))||!/^#[0-9A-F]{6}$/i.test(s.color)||!/^#[0-9A-F]{6}$/i.test(s.background)||![0,35,65,85].includes(s.opacity)||![24,32,40].includes(s.size)||!['bold','regular'].includes(s.font)||!['bottom','middle'].includes(s.position))throw Error('subtitle_style_invalid');return s;
}
function subtitleEditedContent(job){
 const lines=job.subtitle_edits?.lines||job.translation?.lines_fa,segments=job.subtitle_edits?.segments||job.transcript?.segments;
 if(!Array.isArray(lines)||!Array.isArray(segments)||lines.length!==segments.length||!lines.length||lines.length>160)throw Error('subtitle_segments_invalid');
 let end=0;segments.forEach((s,i)=>{if(!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<end||s.end<=s.start||s.end>Math.min(181,Number(job.duration)||181)||typeof lines[i]!=='string'||!lines[i].trim()||lines[i].length>240||/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(lines[i]))throw Error('subtitle_segments_invalid');end=s.end;});return {lines:lines.map(s=>s.trim().replace(/\s+/g,' ')),segments};
}
function subtitleStyledPath(job){return Number(job.style_revision)>0?'subtitles/'+job.id+'/style-'+Number(job.style_revision)+'.mp4':subtitleOutputPath(job.id);}

const SUBTITLE_LAYOUT_VERSION='fa-layout-v2';
const SUBTITLE_WATERMARK_VERSION='radin-subtitle-layout-v2';
const VIDEO_LAYOUT=Object.freeze({logo:Object.freeze({width:.10,top:.05,right:.05}),subtitles:Object.freeze({width:.90,bottom:.20,maxLines:2})});
function subtitleLayerPlacement(start,end){return 'fl_layer_apply,g_south,y_'+VIDEO_LAYOUT.subtitles.bottom.toFixed(2)+',so_'+start.toFixed(3)+',eo_'+end.toFixed(3);}
function subtitleLogoTransform(){return 'l_newsroom:radin-watermark-v1,fl_relative,w_'+VIDEO_LAYOUT.logo.width.toFixed(2)+',o_75/fl_layer_apply,g_north_east,x_'+VIDEO_LAYOUT.logo.right.toFixed(2)+',y_'+VIDEO_LAYOUT.logo.top.toFixed(2)+'/f_mp4,vc_h264,ac_aac';}
function videoWatermarkVersion(media){return media?.type==='video'&&/^[a-f0-9-]{36}$/i.test(String(media.subtitle_job_id||''))?SUBTITLE_WATERMARK_VERSION:'radin-v1';}
function subtitleOutputPath(jobId){if(!/^[a-f0-9-]{36}$/i.test(jobId))throw Error('subtitle_job_invalid');return 'subtitles/'+jobId+'/persian-layout-v2.mp4';}

async function cleanSubtitleVideo(db,item,source){
 const direct=item.video_file_id===source&&/^[a-f0-9-]{36}$/i.test(String(item.telegram_subtitle_job_id||''));const m=direct?{subtitle_job_id:item.telegram_subtitle_job_id}:item.instagram_media?.find(m=>m.type==='video'&&m.file_id===source&&/^[a-f0-9-]{36}$/i.test(String(m.subtitle_job_id||'')));if(!m)return null;
 const r=await db.from('video_persian_jobs').select('id,item_id,actor_id,state,output_path,style_revision').eq('id',m.subtitle_job_id).eq('item_id',item.id).eq('actor_id',item.telegram_chat_id).maybeSingle();
 const job=r.data;if(r.error||!job||!['review','applied'].includes(job.state))throw Error('watermark_subtitle_source_unavailable');
 const current=subtitleStyledPath(job),legacy='subtitles/'+job.id+'/persian.mp4';if(![current,legacy].includes(job.output_path))throw Error('watermark_subtitle_source_invalid');
 const bucket=db.storage.from('instagram-imports');let path=current,file=await bucket.download(current);if(!file.data&&job.output_path!==current&&!(job.style_revision>0)){path=legacy;file=await bucket.download(legacy);}
 if(file.error||!file.data||file.data.size>20*1024*1024)throw Error('watermark_subtitle_source_unavailable');
 return {jobId:job.id,identity:'subtitle:'+job.id+':'+path,response:new Response(file.data,{headers:{'content-type':'video/mp4'}})};
}

// Inspect ISO BMFF track handlers, not arbitrary strings inside media samples.
function mp4TrackKinds(bytes){
 const tracks=new Set(),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const walk=(start,end,depth)=>{
  if(depth>5)throw Error('instagram_video_container_invalid');
  for(let at=start;at+8<=end;){
   let size=view.getUint32(at),header=8;
   const type=String.fromCharCode(...bytes.slice(at+4,at+8));
   if(size===1){if(at+16>end)throw Error('instagram_video_container_invalid');size=view.getUint32(at+8)*4294967296+view.getUint32(at+12);header=16;}
   if(size===0)size=end-at;
   if(!Number.isSafeInteger(size)||size<header||at+size>end)throw Error('instagram_video_container_invalid');
   if(['moov','trak','mdia'].includes(type))walk(at+header,at+size,depth+1);
   if(type==='hdlr'&&size>=header+12)tracks.add(String.fromCharCode(...bytes.slice(at+header+8,at+header+12)));
   at+=size;
  }
 };
 walk(0,bytes.length,0);return {video:tracks.has('vide'),audio:tracks.has('soun')};
}


function assertWatermarkAudioPreserved(source,output){if(mp4TrackKinds(source).audio&&!mp4TrackKinds(output).audio)throw Error('watermark_audio_lost');}
// Generated economic/creative templates must never receive an added watermark.
function isGeneratedTemplateUrl(base,itemId,value){
 const prefix=base+'/storage/v1/object/public/radin-graphics/';if(typeof value!=='string'||!value.startsWith(prefix))return false;
 const path=value.slice(prefix.length),id=String(itemId);
 return (path.startsWith('news/'+id+'-')&&path.endsWith('.png'))||(path.startsWith('instagram/story/'+id+'-')&&path.endsWith('.png'))||(path.startsWith('infographics/'+id+'-')&&/\.(?:png|jpg)$/.test(path))||(path.startsWith('news-submissions/ai-'+id+'-')&&path.endsWith('.jpg'))||path==='news-submissions/template-'+id+'.png';
}
async function cleanGeneratedTemplateUrl(db,base,itemId,value,{required=false}={}){
 if(isGeneratedTemplateUrl(base,itemId,value))return value;
 const prefix=base+'/storage/v1/object/public/radin-graphics/watermark/'+itemId+'/';
 if(typeof value!=='string'||!value.startsWith(prefix)){if(required&&String(value).includes('/radin-graphics/watermark/'))throw Error('template_original_invalid');return null;}
 const target=value.slice(prefix.length).replace(/\.png$/,'');if(!/^[a-f0-9]{64}$/.test(target))throw Error('template_original_invalid');
 const hash=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(x=>x.toString(16).padStart(2,'0')).join('');
 for(const dir of ['news','instagram/story','infographics','news-submissions']){
  const {data:files,error}=await db.storage.from('radin-graphics').list(dir,{search:itemId,limit:1000,sortBy:{column:'name',order:'desc'}});
  if(error)throw Error('template_original_lookup_failed');
  for(const file of files||[]){const candidate=base+'/storage/v1/object/public/radin-graphics/'+dir+'/'+file.name;if(!isGeneratedTemplateUrl(base,itemId,candidate))continue;
   if(await hash('radin-v1|'+itemId+'|image|'+candidate)===target)return candidate;
  }
 }
 if(required)throw Error('template_original_unavailable');return null;
}

function publicHttpUrl(value:string):URL{
 const url=new URL(value);const h=url.hostname.toLowerCase().replace(/^\[|\]$/g,'');
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||(url.port&&!['80','443'].includes(url.port))||value.length>4096)throw new Error('unsafe_source_url');
 if(h==='localhost'||h.endsWith('.localhost')||h.endsWith('.local')||h.endsWith('.internal')||h==='metadata.google.internal')throw new Error('private_source_host');
 return url;
}
function isPublicAddress(ip:string):boolean{
 const v=ip.toLowerCase();
 if(v.includes(':'))return !(/^(?:::|fe[89ab]|f[cd]|ff|2001:db8)/.test(v)||v.includes('::ffff:'));
 const p=v.split('.').map(Number);if(p.length!==4||p.some(x=>!Number.isInteger(x)||x<0||x>255))return false;
 return !(p[0]===0||p[0]===10||p[0]===127||p[0]>=224||p[0]===169&&p[1]===254||p[0]===172&&p[1]>=16&&p[1]<=31||p[0]===192&&(p[1]===168||p[1]===0||p[1]===2)||p[0]===100&&p[1]>=64&&p[1]<=127||p[0]===198&&(p[1]===18||p[1]===19||p[1]===51)||p[0]===203&&p[1]===0&&p[2]===113);
}
async function publicSourceFetch(value:string,init:RequestInit={},resolve=async(host:string)=>{
 const records=await Promise.allSettled([Deno.resolveDns(host,'A'),Deno.resolveDns(host,'AAAA')]);return records.flatMap(x=>x.status==='fulfilled'?x.value:[]);
}):Promise<Response>{
 let url=publicHttpUrl(value);
 for(let hop=0;hop<4;hop++){
  const host=url.hostname.replace(/^\[|\]$/g,'');const ips=/^[\d.]+$/.test(host)||host.includes(':')?[host]:await resolve(host);
  if(!ips.length||ips.some(ip=>!isPublicAddress(ip)))throw new Error('private_or_unresolved_source');
  const response=await fetch(url,{...init,redirect:'manual'});
  if(![301,302,303,307,308].includes(response.status))return response;
  if(init.redirect==='error'){await response.body?.cancel();throw new Error('source_redirect_disallowed');}
  const location=response.headers.get('location');await response.body?.cancel();if(!location)throw new Error('invalid_source_redirect');url=publicHttpUrl(new URL(location,url).href);
 }
 throw new Error('source_redirect_limit');
}
async function limitedBody(response:Response,maxBytes:number):Promise<Uint8Array>{
 if(Number(response.headers.get('content-length')||0)>maxBytes)throw new Error('source_body_too_large');
 const reader=response.body?.getReader();if(!reader)return new Uint8Array();const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>maxBytes)throw new Error('source_body_too_large');chunks.push(value);}}catch(error){await reader.cancel();throw error;}
 const result=new Uint8Array(size);let at=0;for(const chunk of chunks){result.set(chunk,at);at+=chunk.length;}return result;
}

import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
const WATERMARK_VERSION='radin-v1';
const WATERMARK_LOGO='newsroom/radin-watermark-v1';
function watermarkTransform(type,subtitled=false){
 if(!['image','video'].includes(type))throw Error('watermark_type_invalid');
 if(type==='video')return subtitleLogoTransform();
 return 'l_newsroom:radin-watermark-v1,fl_relative,w_0.14,o_75/fl_layer_apply,g_south_east,x_0.10,y_0.22/'+(type==='video'?'f_mp4,vc_h264,ac_aac':'f_png');
}
function instagramSafeFooterTransform(type){
 if(!['image','video'].includes(type))throw Error('watermark_type_invalid');
 return 'c_pad,w_1.0,h_1.16,fl_relative,g_north,b_rgb:071426/l_newsroom:radin-watermark-v1,c_fit,fl_relative,w_0.12,h_0.08,o_90/fl_layer_apply,g_south_east,x_0.03,y_0.02/'+(type==='video'?'f_mp4,vc_h264,ac_aac':'f_png');
}
async function cloudSignature(params,secret){
 const input=Object.keys(params).sort().map(k=>k+'='+params[k]).join('&')+secret;
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input)))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function wmBoundedBytes(response,max){
 if(!response.ok||response.redirected)throw Error('watermark_download_failed');
 if(Number(response.headers.get('content-length'))>max)throw Error('watermark_file_too_large');
 const reader=response.body?.getReader();if(!reader)throw Error('watermark_empty_media');let length=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>max)throw Error('watermark_file_too_large');chunks.push(value);}}catch(e){await reader.cancel();throw e;}
 const out=new Uint8Array(length);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}return out;
}
function watermarkMp4Duration(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const child=(start,end,wanted)=>{
  for(let at=start;at+8<=end;){
   let size=v.getUint32(at),header=8;
   if(size===1){if(at+16>end)return null;size=v.getUint32(at+8)*4294967296+v.getUint32(at+12);header=16;}
   if(size===0)size=end-at;
   if(!Number.isSafeInteger(size)||size<header||size>end-at)return null;
   if(String.fromCharCode(...bytes.subarray(at+4,at+8))===wanted)return [at+header,at+size];
   at+=size;
  }
  return null;
 };
 const movie=child(0,bytes.length,'moov'),header=movie&&child(movie[0],movie[1],'mvhd');
 if(!header)return null;
 const [start,end]=header,version=bytes[start];
 if(version!==0&&version!==1)return null;
 const offset=start+(version===1?20:12);
 if(offset+(version===1?12:8)>end)return null;
 const scale=v.getUint32(offset);
 const ticks=version===1?v.getUint32(offset+4)*4294967296+v.getUint32(offset+8):v.getUint32(offset+4);
 if(!scale||!Number.isSafeInteger(ticks)||ticks<=0||ticks===4294967295&&version===0)return null;
 return ticks/scale;
}
function watermarkTelegramFilePath(status,payload){
 const file=payload?.result;
 if(status===413||Number(file?.file_size)>20*1024*1024||status===400&&/file is too big|file too large/i.test(String(payload?.description||'')))throw Error('watermark_telegram_download_limit');
 if(status===429||status>=500)throw Error('watermark_telegram_download_busy');
 if(status>=400||payload?.ok!==true||!file?.file_path)throw Error('watermark_telegram_file_unavailable');
 if(!/^[A-Za-z0-9_./-]+$/.test(file.file_path)||file.file_path.includes('..')||file.file_path.startsWith('/'))throw Error('watermark_source_invalid');
 return file.file_path;
}
function watermarkMagic(bytes,type){
 const png=[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
 if(type==='video')return String.fromCharCode(...bytes.slice(4,8))==='ftyp';
 return png||(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)||(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP');
}
async function ensureMediaWatermark(db,itemId){
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET');
 const r=await fetch(url+'/functions/v1/radin-media-watermark',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key,'x-radin-telegram-secret':secret},body:JSON.stringify({item_id:itemId}),signal:AbortSignal.timeout(115000)});
 const result=await r.json().catch(()=>({}));if(!r.ok||!result.ok)throw Error('واترمارک کامل نشد؛ خبر منتشر نشده است. '+(result.error==='watermark_pending'?'پردازش قبلی در حال بررسی است؛ دوباره تولید نکنید.':'کد: '+(result.error||'watermark_failed')));
 return result;
}
async function watermarkAsset(itemId,url){
 const r=await fetch(Deno.env.get('SUPABASE_URL')+'/functions/v1/radin-media-watermark',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),'x-radin-telegram-secret':Deno.env.get('TELEGRAM_WEBHOOK_SECRET')},body:JSON.stringify({item_id:itemId,asset_url:url}),signal:AbortSignal.timeout(100000)});
 const result=await r.json().catch(()=>({}));if(!r.ok||!result.ok||!result.url)throw Error('واترمارک تصویر کامل نشد؛ انتشار متوقف شد.');return result.url;
}

const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
const uuid=(v:unknown)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(v));
const sha=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return json({error:'POST required'},405);
 const base=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',internal=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'';
 if(!base||!key)return json({error:'server_configuration_missing'},503);
 const db=createClient(base,key,{auth:{persistSession:false,autoRefreshToken:false}});
 let instagramFooter=false;
 let allowed=Boolean(internal&&req.headers.get('authorization')==='Bearer '+key&&req.headers.get('x-radin-telegram-secret')===internal);
 const cron=req.headers.get('x-radin-cron-secret');if(!allowed&&cron){const r=await db.rpc('verify_radin_cron_secret',{candidate:cron});allowed=!r.error&&r.data===true;}
 if(!allowed)return json({error:'Unauthorized'},401);
 let body:any;try{const text=await req.text();if(text.length>1100000)return json({error:'request_too_large'},413);body=JSON.parse(text);}catch{return json({error:'invalid_json'},400);}
 const cloud=(Deno.env.get('CLOUDINARY_CLOUD_NAME')||'').trim(),api=(Deno.env.get('CLOUDINARY_API_KEY')||'').trim(),secret=(Deno.env.get('CLOUDINARY_API_SECRET')||'').trim(),bot=Deno.env.get('BOT_TOKEN')||'';
 const configured=/^[a-z0-9_-]+$/i.test(cloud)&&/^\d+$/.test(api)&&Boolean(secret&&bot);
 if((body.op||body.asset_url)&&!configured)return json({error:'watermark_not_configured'},503);
 async function upload(bytes:Uint8Array,type:string,id:string,logo=false,subtitled=false){
  if(!logo){
   const usageResponse=await fetch('https://api.cloudinary.com/v1_1/'+cloud+'/usage',{headers:{authorization:'Basic '+btoa(api+':'+secret)},redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!usageResponse.ok)throw Error('watermark_quota_unavailable');const usage=await usageResponse.json();
   const used=Number(usage.credits?.usage),limit=Number(usage.credits?.limit);if(!Number.isFinite(used)||!Number.isFinite(limit)||limit<=0)throw Error('watermark_quota_unavailable');if(used>=limit*0.8)throw Error('watermark_quota_limit');
  }
  const params:any={public_id:id,timestamp:Math.floor(Date.now()/1000),overwrite:'false',type:logo?'upload':'authenticated'};
  if(!logo)params.transformation=instagramFooter?instagramSafeFooterTransform(type):watermarkTransform(type,subtitled);
  const form=new FormData();for(const [k,v]of Object.entries(params))form.append(k,String(v));form.append('api_key',api);form.append('signature_algorithm','sha256');form.append('signature',await cloudSignature(params,secret));form.append('file',new Blob([bytes],{type:type==='video'?'video/mp4':'image/png'}),type==='video'?'media.mp4':'media.png');
  const response=await fetch('https://api.cloudinary.com/v1_1/'+cloud+'/'+type+'/upload',{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(65000)});const out=await response.json();
  if(!response.ok||out.error||!out.public_id)throw Error('watermark_provider_rejected');
  if(type==='video'&&Number(out.duration)>180)throw Error('watermark_duration_limit');
  return out;
 }
 async function resultBytes(asset:any,type:string){
  const suffix='v'+asset.version+'/'+asset.public_id+'.'+asset.format;
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(suffix+secret)));let binary='';for(const b of digest)binary+=String.fromCharCode(b);const sig=btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').slice(0,8);
  return wmBoundedBytes(await fetch('https://res.cloudinary.com/'+cloud+'/'+type+'/authenticated/s--'+sig+'--/'+suffix,{redirect:'error',signal:AbortSignal.timeout(25000)}),type==='video'?25*1024*1024:10*1024*1024);
 }
 if(body.op==='cloudinary_usage'){
  try{const response=await fetch('https://api.cloudinary.com/v1_1/'+cloud+'/usage',{headers:{authorization:'Basic '+btoa(api+':'+secret)},redirect:'error',signal:AbortSignal.timeout(10000)});if(!response.ok)return json({error:'cloudinary_usage_unavailable'},502);const u=await response.json();const pick=x=>x?Object.fromEntries(['usage','limit','used_percent','credits_usage'].filter(k=>Number.isFinite(x[k])).map(k=>[k,x[k]])):null;return json({ok:true,plan:u.plan||null,last_updated:u.last_updated||null,date_requested:u.date_requested||null,credits:pick(u.credits),transformations:pick(u.transformations),storage:pick(u.storage),bandwidth:pick(u.bandwidth)});}catch{return json({error:'cloudinary_usage_unavailable'},502);}
 }
 if(body.op==='preview_subtitle_geometry'){
  try{const assistants=await db.from('telegram_assistants').select('telegram_user_id').eq('active',true);if(assistants.error)throw Error('geometry_staff_unavailable');const staff=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462',...assistants.data.map(a=>String(a.telegram_user_id))];const result=await previewStoredSubtitleGeometry({db,jobId:body.job_id,staffIds:staff,base,send:async form=>{const r=await fetch('https://api.telegram.org/bot'+bot+'/sendVideo',{method:'POST',body:form,signal:AbortSignal.timeout(45000)});return r.json();}});return json(result);}catch(e){return json({error:/^\w+$/.test(e.message)?e.message:'geometry_preview_failed'},409);}
 }
 if(body.op==='inspect_subtitle_geometry'){
  if(!uuid(body.job_id))return json({error:'invalid_job'},400);
  const r=await db.from('video_persian_jobs').select('id,source_path,output_path').eq('id',body.job_id).maybeSingle();if(r.error||!r.data)return json({error:'video_not_found'},404);
  try{const result={};for(const [kind,path]of Object.entries({source:r.data.source_path,subtitled:r.data.output_path,watermarked:'subtitles/'+r.data.id+'/watermark-layout-v2.mp4'})){if(!path)continue;const f=await db.storage.from('instagram-imports').download(String(path));if(f.error||!f.data){result[kind]={missing:true};continue;}if(f.data.size>40*1024*1024)throw Error('video_geometry_size_limit');result[kind]=mp4VideoGeometry(new Uint8Array(await f.data.arrayBuffer()));}return json({ok:true,geometry:result});}catch{return json({error:'video_geometry_inspection_failed'},422);}
 }
 if(body.op==='provision_logo'){
  if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(body.logo||''))return json({error:'invalid_logo'},400);
  try{const bytes=Uint8Array.from(atob(body.logo.split(',')[1]),c=>c.charCodeAt(0));if(bytes.length>800000||!watermarkMagic(bytes,'image'))return json({error:'invalid_logo'},400);const a=await upload(bytes,'image',WATERMARK_LOGO,true);return json({ok:true,logo_id:a.public_id});}catch{return json({error:'logo_provision_failed'},502);}
 }
 if(body.op==='self_test'){
  if(!['image','video'].includes(body.type)||!/^[A-Za-z0-9+/=]+$/.test(body.data||'')||body.data.length>900000)return json({error:'invalid_test_media'},400);
  try{const input=Uint8Array.from(atob(body.data),c=>c.charCodeAt(0));if(!watermarkMagic(input,body.type))throw Error('watermark_media_invalid');
   const hash=await sha(body.data),asset=await upload(input,body.type,'newsroom/tests/'+hash),out=await resultBytes(asset,body.type);
   const path='watermark-tests/'+hash+(body.type==='video'?'.mp4':'.png');const r=await db.storage.from('instagram-imports').upload(path,out,{contentType:body.type==='video'?'video/mp4':'image/png',upsert:true});if(r.error)throw Error('watermark_storage_failed');
   const signed=await db.storage.from('instagram-imports').createSignedUrl(path,3600);if(signed.error)throw Error('watermark_test_link_failed');
   return json({ok:true,url:signed.data.signedUrl,bytes:out.length,width:asset.width,height:asset.height,duration:asset.duration||null});
  }catch(e){return json({ok:false,error:/^(?:watermark|template)_[a-z_]+$/.test(String(e.message))?e.message:'watermark_test_failed'},502);}
 }
 if(!uuid(body.item_id))return json({error:'invalid_item'},400);
 const {data:item,error}=await db.from('news_items').select('id,source_type,telegram_chat_id,published,review_status,graphic_image_url,original_image_url,video_file_id,telegram_subtitle_job_id,instagram_mode,instagram_media,telegram_generate_graphic,editorial_revision,publication_state,instagram_processing_choice').eq('id',body.item_id).maybeSingle();
 if(error||!item||(item.published&&!body.asset_url)||item.review_status==='rejected')return json({error:'watermark_item_unavailable'},409);
 if(!body.asset_url&&body.op!=='preview_subtitle_layout'&&['claimed','sending','unknown','sent'].includes(item.publication_state))return json({error:'watermark_publication_locked'},409);
 const owners=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462'];
 const assistants=await db.from('telegram_assistants').select('telegram_user_id').eq('active',true);if(assistants.error)return json({error:'watermark_staff_lookup_failed'},503);
 if(item.telegram_chat_id!==null&&![...owners,...assistants.data.map((a:any)=>String(a.telegram_user_id))].includes(String(item.telegram_chat_id)))return json({ok:true,skipped:'non_staff_brand',...(body.asset_url?{url:body.asset_url}:{})});
 if(!body.asset_url&&item.source_type==='telegram'&&item.video_file_id&&!item.telegram_subtitle_job_id){
  const preference=await db.from('plain_video_watermark_preferences').select('enabled').eq('actor_id',item.telegram_chat_id).maybeSingle();if(preference.error)return json({error:'watermark_policy_unavailable'},503);
  if(preference.data?.enabled!==true)return json({ok:true,processed:0,skipped:'plain_telegram_video_watermark_disabled'});
 }
 if(!body.asset_url&&['direct','poster'].includes(item.instagram_processing_choice)&&!item.telegram_subtitle_job_id&&!item.instagram_media?.some((m:any)=>m.subtitle_job_id))return json({ok:true,processed:0,skipped:'instagram_explicit_no_watermark'});
 if(!configured)return json({error:'watermark_not_configured'},503);
 instagramFooter=item.instagram_processing_choice==='watermark'&&item.instagram_mode==='original';
 const daily=await db.from('media_watermark_jobs').select('source_hash',{count:'exact',head:true}).gte('created_at',new Date(Date.now()-86400000).toISOString());
 if(daily.error)return json({error:'watermark_cache_unavailable'},503);
 const started=Date.now();
 async function transform(source:string,type:string,index:number){
  const subtitle=type==='video'?await cleanSubtitleVideo(db,item,source):null;
  const version=instagramFooter?'radin-safe-footer-v1':subtitle?SUBTITLE_WATERMARK_VERSION:WATERMARK_VERSION;
  const hash=await sha(version+'|'+item.id+'|'+type+'|'+(subtitle?.identity||source));
  const prior=await db.from('media_watermark_jobs').select('*').eq('source_hash',hash).maybeSingle();if(prior.error)throw Error('watermark_cache_unavailable');
  if(prior.data){if(prior.data.state==='ready')return prior.data.result;throw Error(prior.data.state==='processing'?'watermark_pending':prior.data.error_code==='watermark_duration_limit'?'watermark_duration_limit':prior.data.state==='failed'&&['watermark_telegram_download_limit','watermark_file_too_large','watermark_telegram_file_unavailable','watermark_telegram_download_busy','watermark_media_invalid'].includes(prior.data.error_code)?prior.data.error_code:'watermark_requires_review');}
  if(Number(daily.count)>=60)throw Error('watermark_daily_limit');
  if(Date.now()-started>75000)throw Error('watermark_resume_required');
  const claimed=await db.from('media_watermark_jobs').insert({source_hash:hash,item_id:item.id,kind:type,state:'processing'});if(claimed.error)throw Error('watermark_pending');
  let submitted=false;
  try{
   let response;
   if(subtitle)response=subtitle.response;
   else if(type==='image'&&/^https?:\/\//.test(source)){if(source.startsWith(base+'/storage/v1/object/public/radin-graphics/'))response=await fetch(source,{redirect:'error',signal:AbortSignal.timeout(15000)});else if(source===item.original_image_url)response=await publicSourceFetch(source,{redirect:'error',signal:AbortSignal.timeout(15000)});else throw Error('watermark_source_invalid');}
   else{
    if(!/^[A-Za-z0-9_-]{10,1000}$/.test(source))throw Error('watermark_source_invalid');
    const r=await fetch('https://api.telegram.org/bot'+bot+'/getFile',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({file_id:source}),signal:AbortSignal.timeout(15000)});const f=await r.json().catch(()=>null);
    const filePath=watermarkTelegramFilePath(r.status,f);
    response=await fetch('https://api.telegram.org/file/bot'+bot+'/'+filePath,{redirect:'error',signal:AbortSignal.timeout(20000)});
   }
   const bytes=await wmBoundedBytes(response,type==='video'?20*1024*1024:10*1024*1024);if(!watermarkMagic(bytes,type))throw Error('watermark_media_invalid');
   if(type==='video'&&(watermarkMp4Duration(bytes)??0)>180)throw Error('watermark_duration_limit');
   submitted=true;const asset=await upload(bytes,type,'newsroom/media/'+hash,false,Boolean(subtitle));
   const output=await resultBytes(asset,type);if(!watermarkMagic(output,type))throw Error('watermark_output_invalid');if(type==='video')assertWatermarkAudioPreserved(bytes,output);
   let result:any,previewUrl=null;if(subtitle){const path='subtitles/'+subtitle.jobId+'/watermark-layout-v2.mp4',stored=await db.storage.from('instagram-imports').upload(path,output,{contentType:'video/mp4',upsert:true});if(stored.error)throw Error('watermark_storage_failed');const signed=await db.storage.from('instagram-imports').createSignedUrl(path,3600);if(signed.error)throw Error('watermark_storage_failed');previewUrl=signed.data?.signedUrl;}
   if(type==='image'&&/^https?:\/\//.test(source)){
    const path='watermark/'+item.id+'/'+hash+'.png';const saved=await db.storage.from('radin-graphics').upload(path,output,{contentType:'image/png',upsert:false});if(saved.error)throw Error('watermark_storage_failed');
    result={url:db.storage.from('radin-graphics').getPublicUrl(path).data.publicUrl,kind:type,bytes:output.length};
   }else{
    const geometry=type==='video'?telegramVideoGeometry(output):null;const form=new FormData();if(geometry)for(const [k,v]of Object.entries(geometry))form.append(k,String(v));form.append('chat_id',String(item.telegram_chat_id));form.append(type==='video'?'video':'photo',new Blob([output],{type:type==='video'?'video/mp4':'image/png'}),type==='video'?'watermarked.mp4':'watermarked.png');form.append('caption',subtitle?'🎞 پیش‌نمایش خصوصی با جانمایی اصلاح‌شده؛ این ارسال، انتشار در کانال نیست.':'🎞 نسخهٔ واترمارک‌شده — پیش‌نمایش خصوصی؛ هنوز منتشر نشده است.');form.append('supports_streaming','true');form.append('disable_notification','true');
    const r=await fetch('https://api.telegram.org/bot'+bot+'/'+(type==='video'?'sendVideo':'sendPhoto'),{method:'POST',body:form,signal:AbortSignal.timeout(30000)});const sent=await r.json();const fileId=type==='video'?sent.result?.video?.file_id:sent.result?.photo?.at(-1)?.file_id;if(!r.ok||!sent.ok||!fileId)throw Error('watermark_private_preview_failed');
    if(geometry)assertTelegramVideoGeometry(sent.result.video,geometry);result={file_id:fileId,...(geometry||{}),kind:type,bytes:output.length,preview_id:sent.result.message_id,...(previewUrl?{url:previewUrl}:{})};
   }
   const done=await db.from('media_watermark_jobs').update({state:'ready',result,updated_at:new Date().toISOString()}).eq('source_hash',hash).eq('state','processing');if(done.error)throw Error('watermark_receipt_uncertain');return result;
  }catch(e){await db.from('media_watermark_jobs').update({state:submitted?'unknown':'failed',error_code:/^(?:watermark|template)_[a-z_]+$/.test(String(e.message))?e.message:'watermark_failed',updated_at:new Date().toISOString()}).eq('source_hash',hash).eq('state','processing');throw e;}
 }
 try{
  if(body.op==='preview_subtitle_layout'){const m=item.video_file_id&&item.telegram_subtitle_job_id?{file_id:item.video_file_id,index:0}:item.instagram_media?.find((m:any)=>m.type==='video'&&m.subtitle_job_id);if(!m)throw Error('watermark_subtitle_source_unavailable');const out=await transform(m.file_id,'video',m.index);return json({ok:true,preview_only:true,...out});}
  if(body.asset_url){if(typeof body.asset_url!=='string'||(!body.asset_url.startsWith(base+'/storage/v1/object/public/radin-graphics/')&&body.asset_url!==item.original_image_url))throw Error('watermark_source_invalid');const clean=await cleanGeneratedTemplateUrl(db,base,item.id,body.asset_url,{required:body.asset_url===item.graphic_image_url&&item.telegram_generate_graphic!==false});if(clean)return json({ok:true,url:clean,skipped:'generated_template_no_watermark'});if(body.asset_url.includes('/watermark/'))return json({ok:true,url:body.asset_url,cached:true});const out=await transform(body.asset_url,'image',0);return json({ok:true,url:out.url});}
  const update:any={};let count=0;
  const cleanGraphic=item.graphic_image_url?await cleanGeneratedTemplateUrl(db,base,item.id,item.graphic_image_url,{required:item.telegram_generate_graphic!==false}):null;
  if(cleanGraphic&&cleanGraphic!==item.graphic_image_url){update.graphic_image_url=cleanGraphic;count++;}
  if(item.instagram_mode==='original'&&Array.isArray(item.instagram_media)){
   let cover=null;
   if(item.telegram_generate_graphic&&item.graphic_image_url&&item.instagram_media.some((m:any)=>m.type==='video')){cover=cleanGraphic||item.graphic_image_url;}
   const media=[];for(let i=0;i<item.instagram_media.length;i++){const m=item.instagram_media[i],expected=instagramFooter?'radin-safe-footer-v1':videoWatermarkVersion(m);let next=m;if(body.op!=='clean_templates'&&m.watermark_version!==expected){const out=await transform(m.file_id,m.type==='video'?'video':'image',i);next={...m,file_id:out.file_id||out.url,watermark_version:expected};count++;}if(m.type==='video'&&cover&&next.cover!==cover){next={...next,cover};count++;}media.push(next);}update.instagram_media=media;
  }else{
   if(body.op!=='clean_templates'&&item.graphic_image_url&&!cleanGraphic&&!item.graphic_image_url.includes('/watermark/')){const out=await transform(item.graphic_image_url,'image',0);update.graphic_image_url=out.url;count++;}
   if(body.op!=='clean_templates'&&item.video_file_id){const prior=await db.from('media_watermark_jobs').select('result').eq('item_id',item.id).eq('kind','video').eq('state','ready');if(prior.error)throw Error('watermark_cache_unavailable');if(!prior.data.some((r:any)=>r.result?.file_id===item.video_file_id)){const out=await transform(item.video_file_id,'video',1);update.video_file_id=out.file_id;count++;}}
  }
  if(count){const saved=await db.from('news_items').update(update).eq('id',item.id).eq('editorial_revision',item.editorial_revision).eq('published',false).not('publication_state','in','(claimed,sending,unknown,sent)').neq('review_status','rejected').select('id').maybeSingle();if(saved.error||!saved.data)throw Error('watermark_story_changed');}
  return json({ok:true,processed:count,version:WATERMARK_VERSION});
 }catch(e){const code=/^(?:watermark|template)_[a-z_]+$/.test(String(e.message))?e.message:'watermark_failed';return json({ok:false,error:code},409);}
});
