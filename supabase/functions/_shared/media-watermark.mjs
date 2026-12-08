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
export function watermarkMagic(bytes,type){
 const png=[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
 if(type==='video')return String.fromCharCode(...bytes.slice(4,8))==='ftyp';
 return png||(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)||(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP');
}
export async function ensureMediaWatermark(db,itemId){
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET');
 const r=await fetch(url+'/functions/v1/radin-media-watermark',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+key,'x-radin-telegram-secret':secret},body:JSON.stringify({item_id:itemId}),signal:AbortSignal.timeout(115000)});
 const result=await r.json().catch(()=>({}));if(!r.ok||!result.ok)throw Error('واترمارک کامل نشد؛ خبر منتشر نشده است. '+(result.error==='watermark_pending'?'پردازش قبلی در حال بررسی است؛ دوباره تولید نکنید.':'کد: '+(result.error||'watermark_failed')));
 return result;
}
export async function watermarkAsset(itemId,url){
 const r=await fetch(Deno.env.get('SUPABASE_URL')+'/functions/v1/radin-media-watermark',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),'x-radin-telegram-secret':Deno.env.get('TELEGRAM_WEBHOOK_SECRET')},body:JSON.stringify({item_id:itemId,asset_url:url}),signal:AbortSignal.timeout(100000)});
 const result=await r.json().catch(()=>({}));if(!r.ok||!result.ok||!result.url)throw Error('واترمارک تصویر کامل نشد؛ انتشار متوقف شد.');return result.url;
}
