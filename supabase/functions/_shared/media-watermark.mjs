import {subtitleLogoTransform} from './video-layout.mjs';
import {mp4TrackKinds} from './mp4-tracks.mjs';
export function assertWatermarkAudioPreserved(source,output){if(mp4TrackKinds(source).audio&&!mp4TrackKinds(output).audio)throw Error('watermark_audio_lost');}
export const WATERMARK_VERSION='radin-v1';
export const WATERMARK_LOGO='newsroom/radin-watermark-v1';
export function watermarkTransform(type,subtitled=false){
 if(!['image','video'].includes(type))throw Error('watermark_type_invalid');
 if(type==='video')return subtitleLogoTransform();
 return 'l_newsroom:radin-watermark-v1,fl_relative,w_0.14,o_75/fl_layer_apply,g_south_east,x_0.10,y_0.22/'+(type==='video'?'f_mp4,vc_h264,ac_aac':'f_png');
}
export const INSTAGRAM_SAFE_FOOTER_VERSION='radin-safe-footer-v2';
export const INSTAGRAM_SAFE_FOOTER_ASSET='newsroom/radin-safe-footer-v2';
export const INSTAGRAM_SAFE_FOOTER_LINKS='\n🌐 https://khabarradin.ir\n➤ https://t.me/RadinNews';
export function instagramSafeFooterTransform(type){
 if(!['image','video'].includes(type))throw Error('watermark_type_invalid');
 return 'c_pad,w_1.0,h_1.16,fl_relative,g_north,b_rgb:0b1626/l_newsroom:radin-safe-footer-v2,c_fit,fl_relative,w_1.0,h_0.132/fl_layer_apply,g_south/'+(type==='video'?'f_mp4,vc_h264,ac_aac':'f_png');
}
export async function cloudSignature(params,secret){
 const input=Object.keys(params).sort().map(k=>k+'='+params[k]).join('&')+secret;
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input)))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function wmBoundedBytes(response,max){
 if(!response.ok||response.redirected)throw Error('watermark_download_failed');
 if(Number(response.headers.get('content-length'))>max)throw Error('watermark_file_too_large');
 const reader=response.body?.getReader();if(!reader)throw Error('watermark_empty_media');let length=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>max)throw Error('watermark_file_too_large');chunks.push(value);}}catch(e){await reader.cancel();throw e;}
 const out=new Uint8Array(length);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}return out;
}
export function watermarkMp4Duration(bytes){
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
export function watermarkTelegramFilePath(status,payload){
 const file=payload?.result;
 if(status===413||Number(file?.file_size)>20*1024*1024||status===400&&/file is too big|file too large/i.test(String(payload?.description||'')))throw Error('watermark_telegram_download_limit');
 if(status===429||status>=500)throw Error('watermark_telegram_download_busy');
 if(status>=400||payload?.ok!==true||!file?.file_path)throw Error('watermark_telegram_file_unavailable');
 if(!/^[A-Za-z0-9_./-]+$/.test(file.file_path)||file.file_path.includes('..')||file.file_path.startsWith('/'))throw Error('watermark_source_invalid');
 return file.file_path;
}
export function watermarkMagic(bytes,type){
 const png=[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
 if(type==='video')return String.fromCharCode(...bytes.slice(4,8))==='ftyp';
 return png||(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)||(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP');
}
function watermarkRecoveryText(code){
 switch(code){
  case 'watermark_pending':return 'پردازش قبلی در حال بررسی است؛ دوباره تولید نکنید.';
  case 'watermark_duration_limit':return 'ویدیو از سقف ۳ دقیقه برای واترمارک طولانی‌تر است. یک نسخهٔ کوتاه‌تر بفرستید.';
  case 'watermark_telegram_download_limit':return 'تلگرام فایل را به‌دلیل حجم بالا برای پردازش تحویل نداد. نسخهٔ حداکثر ۲۰ مگابایتی را بفرستید.';
  case 'watermark_file_too_large':return 'حجم فایل از سقف پردازش بالاتر است. نسخهٔ سبک‌تر را بفرستید.';
  case 'watermark_telegram_file_unavailable':case 'watermark_source_invalid':return 'فایل اصلی در دسترس نیست. آن را دوباره مستقیم به ربات بفرستید.';
  case 'watermark_telegram_download_busy':return 'دریافت فایل از تلگرام موقتاً مشکل دارد. اصل فایل را نگه دارید.';
  case 'watermark_media_invalid':return 'فرمت فایل خوانده نشد. برای ویدیو نسخهٔ MP4 بفرستید.';
  default:return 'کد: '+(/^watermark_[a-z_]+$/.test(String(code))?code:'watermark_failed');
 }
}
export async function ensureMediaWatermark(db,itemId){
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET');
 const r=await fetch(url+'/functions/v1/radin-media-watermark',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key,'x-radin-telegram-secret':secret},body:JSON.stringify({item_id:itemId}),signal:AbortSignal.timeout(115000)});
 const result=await r.json().catch(()=>({}));if(!r.ok||!result.ok)throw Error('واترمارک کامل نشد؛ خبر منتشر نشده است. '+watermarkRecoveryText(result.error));
 return result;
}
export async function watermarkAsset(itemId,url){
 const r=await fetch(Deno.env.get('SUPABASE_URL')+'/functions/v1/radin-media-watermark',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),'x-radin-telegram-secret':Deno.env.get('TELEGRAM_WEBHOOK_SECRET')},body:JSON.stringify({item_id:itemId,asset_url:url}),signal:AbortSignal.timeout(100000)});
 const result=await r.json().catch(()=>({}));if(!r.ok||!result.ok||!result.url)throw Error('واترمارک تصویر کامل نشد؛ انتشار متوقف شد.');return result.url;
}
