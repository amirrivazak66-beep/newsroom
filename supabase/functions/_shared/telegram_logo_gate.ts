// Private policy for the supplied red/white/cyan source logo.
// An unavailable or incomplete check never authorizes a send.
const LOGO_MAX_BYTES=48*1024*1024;
type LogoDecision={decision:"clear"|"blocked"|"review";frame?:number;media?:number;reason?:string};
type Medium={type:"photo"|"video";url?:string;file?:string;path?:string};
const logoReview=(reason="unavailable"):LogoDecision=>({decision:"review",reason});
const logoClear=():LogoDecision=>({decision:"clear"});
export function logoGateMessage(result:LogoDecision){
 if(result.decision==="clear")return "";
 if(result.decision==="review"){
  const notes:Record<string,string>={
   scan_timeout:"اسکن کامل ویدیو در زمان مجاز تمام نشد",
   duration_limit:"ویدیو از سقف بررسی کامل لوگو طولانی‌تر است",
   unsupported_dimensions:"ابعاد این ویدیو برای بررسی لوگو پشتیبانی نمی‌شود",
   decode_failed:"سرور نتوانست همهٔ فریم‌های ویدیو را بخواند",
   download_failed:"فایل برای بررسی لوگو از تلگرام به‌طور کامل دریافت نشد",
   telegram_file_too_big:"تلگرام فایل را به‌دلیل حجمش برای بررسی کامل در اختیار ربات نگذاشت",
   checker_busy:"سرویس بررسی لوگو مشغول است؛ کمی بعد همان دکمه را بزنید",
   visual_uncertain:"نشان شبیه لوگوی ممنوع دیده شد، اما تطبیق قطعی نبود",
  };
  return (notes[result.reason||""]||"ارتباط با سرویس بررسی لوگو کامل نشد")+"؛ خبر در پیش‌نویس ماند و منتشر نشد.";
 }
 return "لوگوی ممنوع در رسانه"+(result.media?"ٔ "+result.media:"")+(result.frame&&result.frame>1?"، فریم "+result.frame:"")+" دیده شد؛ ورود به صف و انتشار تلگرام مجاز نیست.";
}
export async function inspectTelegramPublicationLogo(db:any,itemId:string,{actor,revision,includeOutput=true,payload,extraPhoto}:{
 actor?:string;revision?:number;includeOutput?:boolean;payload?:any;extraPhoto?:string
}={}):Promise<LogoDecision>{
 try{
  const result=await db.from("news_items").select("id,telegram_chat_id,editorial_revision,source_type,original_image_url,graphic_image_url,video_file_id,instagram_import_id,instagram_media,telegram_subtitle_job_id,poster_style,graphic_mode").eq("id",itemId).maybeSingle();
  const n=result.data;
  if(result.error||!n||(actor!==undefined&&String(n.telegram_chat_id)!==actor)||(revision!==undefined&&n.editorial_revision!==revision))return logoReview();
  if(!["telegram","instagram"].includes(n.source_type)&&!["economic","creative"].includes(n.poster_style)&&!["economic","creative"].includes(n.graphic_mode))return logoClear();
  const end=Date.now()+105000;
  const signal=()=>AbortSignal.timeout(Math.max(1,end-Date.now()));
  const base=new URL(Deno.env.get("SUPABASE_URL")||"");
  const token=(Deno.env.get("BOT_TOKEN")||"").trim();
  const cloud=Deno.env.get("CLOUDINARY_CLOUD_NAME")||"";
  const renderToken=Deno.env.get("RADIN_RENDER_TOKEN")||Deno.env.get("RADIN_RENDER_PILOT_TOKEN")||Deno.env.get("RENDER_PILOT_TOKEN")||Deno.env.get("RADIN_SUBTITLE_RENDER_TOKEN")||"";
  const work:Medium[]=[];
  if(n.instagram_import_id){
   const x=await db.from("instagram_import_jobs").select("id,item_id,media").eq("id",n.instagram_import_id).eq("item_id",itemId).maybeSingle();
   if(x.error||!Array.isArray(x.data?.media)||!x.data.media.length||x.data.media.length>20)return logoReview();
   for(const m of x.data.media){
    if(!["photo","video"].includes(m.type)||typeof m.storage_path!=="string"||!m.storage_path)return logoReview();
    work.push({type:m.type,path:m.storage_path});
   }
  }else if(n.source_type==="instagram")return logoReview();
  let videoPath:string|undefined;
  if(n.telegram_subtitle_job_id){
   const x=await db.from("video_persian_jobs").select("source_path,source_file_id,output_path,output_file_id").eq("id",n.telegram_subtitle_job_id).eq("item_id",itemId).maybeSingle();
   const v=x.data;
   if(x.error||!v||(!v.source_path&&!v.source_file_id))return logoReview();
   work.push({type:"video",path:v.source_path||undefined,file:v.source_file_id||undefined});
   if(v.output_file_id===n.video_file_id)videoPath=v.output_path||undefined;
  }
  if(n.original_image_url)work.push({type:"photo",url:n.original_image_url});
  if(n.video_file_id&&(!videoPath||includeOutput))work.push({type:"video",path:videoPath,file:n.video_file_id});
  if(includeOutput){
   for(const url of [n.graphic_image_url,payload?.graphic_url,extraPhoto])if(url)work.push({type:"photo",url});
   if(payload?.video_file_id&&payload.video_file_id!==n.video_file_id)work.push({type:"video",file:payload.video_file_id});
   for(const m of (Array.isArray(payload?.instagram_media)?payload.instagram_media:(Array.isArray(n.instagram_media)?n.instagram_media:[]))){
    if(!["photo","video"].includes(m.type)||!m.file_id)return logoReview();
    work.push({type:m.type,file:m.file_id});
    if(m.cover)work.push({type:"photo",url:m.cover});
   }
  }
  if(!work.length)return logoClear();
  if(work.length>50||renderToken.length<32)return logoReview();
  const seen=new Set<string>();
  for(let i=0;i<work.length;i++){
   const m=work[i];
   const identity=m.type+":"+(m.path||m.file||m.url);
   if(seen.has(identity))continue;
   seen.add(identity);
   let url=m.url;
   if(m.path){
    if(!/^[a-zA-Z0-9._/-]{1,512}$/.test(m.path)||m.path.split("/").some(part=>!part||part==="."||part===".."))return logoReview();
    const x=await db.storage.from("instagram-imports").createSignedUrl(m.path,120);
    if(x.error||!x.data?.signedUrl)return logoReview();
    url=x.data.signedUrl;
   }else if(m.file){
    if(!token||!/^[A-Za-z0-9_-]{10,512}$/.test(m.file))return logoReview();
    const file=await fetch("https://api.telegram.org/bot"+token+"/getFile",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({file_id:m.file}),signal:signal(),redirect:"error"});
    const t=await file.json().catch(()=>null);
    const path=t?.result?.file_path;
    if(file.status===400&&/file is too big/i.test(String(t?.description||"")))return logoReview("telegram_file_too_big");
    if(!file.ok||t?.ok!==true||typeof path!=="string"||!/^[a-zA-Z0-9._/-]{1,256}$/.test(path)||path.split("/").some((x:string)=>!x||x==="."||x===".."))return logoReview();
    url="https://api.telegram.org/file/bot"+token+"/"+path;
   }
   const u=new URL(String(url||""));
   if(u.protocol!=="https:"||u.username||u.password||u.port||
    !(u.host===base.host&&/^\/storage\/v1\/object\/(public|sign)\/(radin-graphics|instagram-imports|news-media)\//.test(u.pathname)||
    u.host==="api.telegram.org"&&!!m.file&&u.pathname.startsWith("/file/bot"+token+"/")||
    u.host==="res.cloudinary.com"&&!!cloud&&u.pathname.startsWith("/"+cloud+"/")))return logoReview();
   const media=await fetch(u,{redirect:"error",signal:signal()});
   const size=Number(media.headers.get("content-length"));
   if(!media.ok||!Number.isSafeInteger(size)||size<=0||size>LOGO_MAX_BYTES){await media.body?.cancel();return logoReview("download_failed");}
   // The length and actual byte count are checked before transmission. The
   // download URL (and any Telegram token) never leaves this process.
   const bytes=await media.arrayBuffer();
   if(bytes.byteLength!==size)return logoReview("download_failed");
   const r=await fetch("https://newsroom-c9x7.onrender.com/v1/logo-check",{method:"POST",headers:{
    "authorization":"Bearer "+renderToken,"content-type":"application/octet-stream","x-radin-media-kind":m.type
   },body:bytes,signal:signal(),redirect:"error"});
   const quality=await r.json().catch(()=>null);
   if(r.status===503)return logoReview("checker_busy");
   if(!r.ok||!["clear","blocked","review"].includes(quality?.decision)){
    return logoReview(["scan_timeout","duration_limit","unsupported_dimensions","decode_failed","download_failed"].includes(quality?.reason)?quality.reason:"unavailable");
   }
   if(quality.decision!=="clear")return {decision:quality.decision,media:i+1,...(quality.decision==="review"?{reason:"visual_uncertain"}:{}),...(Number.isSafeInteger(quality.frame)&&quality.frame>0?{frame:quality.frame}:{})};
  }
  return logoClear();
 }catch(e){return logoReview(e instanceof Error&&["TimeoutError","AbortError"].includes(e.name)?"scan_timeout":"unavailable");}
}
