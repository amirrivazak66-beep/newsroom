const WATERMARK_VERSION='radin-v1';
const WATERMARK_LOGO='newsroom/radin-watermark-v1';
function watermarkTransform(type){
 if(!['image','video'].includes(type))throw Error('watermark_type_invalid');
 return 'l_newsroom:radin-watermark-v1,fl_relative,w_0.14,o_75/fl_layer_apply,g_south_east,x_0.10,y_0.22/'+(type==='video'?'f_mp4,vc_h264,ac_aac':'f_png');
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

const MAX_NEWS_SOURCE_URL_LENGTH=2048;
const NEWS_SOURCE_POLICY_VERSION='2026-11-29-excluded-outlets-v1';
const BLOCKED_NEWS_SOURCE_DOMAINS=Object.freeze([
 'radiofarda.com','rferl.org','voanews.com','voa.gov','voafarsi.com','persianvoa.com',
 'iranintl.com','iranintl.news','iranintl.tv','iran-international.com',
 'manototv.com','manoto.tv','manoto.news','manotonews.com'
]);
const BLOCKED_NEWS_SOURCE_NAMES='Radio Farda / رادیو فردا; Voice of America / VOA / صدای آمریکا; Iran International / ایران اینترنشنال; Manoto / Manoto TV / من‌وتو';
const policyText=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[\u2010-\u2015]/g,'-').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u200d\p{M}]/gu,' ').replace(/\s+/g,' ').trim();
const namedOutlet=/(?:^|[^\p{L}\p{N}])(?:radio[\s_-]*farda|رادیو\s*فردا|voice[\s_-]*of[\s_-]*america|voa(?:news|farsi)?|صدای\s*[اآ]مریکا|iran[\s_-]*international|iranintl|ایران\s*اینترنشنال|اینترنشنال|manoto(?:[\s_-]*(?:tv|news))?)(?=$|[^\p{L}\p{N}])/iu;
const manotoAttribution=/(?:شبکه|تلویزیون|رسانه|کانال|به\s*گزارش|منبع)\s*[:：-]?\s*من\s*و\s*تو|من\s*و\s*تو.{0,35}(?:گزارش|اعلام|به\s*نقل)/iu;
function blockedNewsSource({url='',title='',text=''}={}){
 if(url){try{const host=new URL(String(url)).hostname.toLowerCase().replace(/\.$/,'');if(BLOCKED_NEWS_SOURCE_DOMAINS.some(d=>host===d||host.endsWith('.'+d)))return true;}catch{}}
 let combined=[url,title,text].filter(Boolean).join(' ');for(let i=0;i<2;i++){try{const decoded=decodeURIComponent(combined);if(decoded===combined)break;combined=decoded;}catch{break;}}
 const normalized=policyText(combined),label=policyText(title);
 return namedOutlet.test(normalized)||manotoAttribution.test(normalized)||/^من\s*و\s*تو(?:\s*(?:نیوز|خبر))?$/.test(label);
}
function blockedNewsResearch(research){
 return Boolean(research&&(research.sources?.some(s=>blockedNewsSource({url:s.url,title:s.title}))||research.points?.some(p=>blockedNewsSource({text:typeof p==='string'?p:p.text}))));
}

function instagramBlockedAuthor(value){
 const name=String(value||'').replace(/^@/,'').toLowerCase().replace(/[._-]/g,'');
 return ['radiofarda','radiofardaofficial','voafarsi','voanews','iranintl','iranintltv','iranintlfarsi','iraninternational','iraninternationaltv','manoto','manototv','manotonews'].includes(name);
}
function instagramUrl(value){
 const u=new URL(String(value));if(u.protocol!=='https:'||u.username||u.password||u.port||!['instagram.com','www.instagram.com','m.instagram.com'].includes(u.hostname.toLowerCase()))throw Error('instagram_url_invalid');
 const m=u.pathname.match(/^\/(?:p|reel|reels)\/([A-Za-z0-9_-]{5,64})\/?$/);if(!m)throw Error('instagram_post_url_required');
 return {shortcode:m[1],url:'https://www.instagram.com/p/'+m[1]+'/'};
}
function instagramCdnUrl(value){
 const u=new URL(String(value));const host=u.hostname.toLowerCase();if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>4096||!['cdninstagram.com','fbcdn.net'].some(d=>host===d||host.endsWith('.'+d)))throw Error('instagram_media_host_invalid');return u.href;
}
function cleanInstagramCaption(value){return String(value||'').normalize('NFKC').replace(/\u0000/g,'').replace(/https?:\/\/[^\s<>]+/gi,'').replace(/(?:^|\s)@[a-z0-9_.]+/gi,' ').trim().slice(0,5000);}
function normalizeInstagramPost(rows,expected){
 if(!Array.isArray(rows)||rows.length!==1)throw Error('instagram_result_count_invalid');const row=rows[0];
 if(row.error||row.isPrivate===true)throw Error('instagram_content_unavailable');
 if(String(row.shortCode||'')!==expected.shortcode&&instagramUrl(row.url||row.inputUrl).shortcode!==expected.shortcode)throw Error('instagram_result_mismatch');
 const username=String(row.ownerUsername||row.owner?.username||'');if(!/^[A-Za-z0-9_.]{1,30}$/.test(username))throw Error('instagram_author_missing');
 if(instagramBlockedAuthor(username)||blockedNewsSource({url:'https://www.instagram.com/'+username+'/',title:username,text:String(row.caption||'')}))throw Error('blocked_source_policy');
 const children=row.type==='Sidecar'?row.childPosts:null;if(row.type==='Sidecar'&&(!Array.isArray(children)||children.length<2))throw Error('instagram_album_incomplete');
 const list=children||[row];if(list.length>20)throw Error('instagram_album_too_large');
 const media=list.map((m,i)=>{const video=m.type==='Video'||m.isVideo===true;if(!video&&!['Image','Sidecar'].includes(m.type||row.type))throw Error('instagram_media_type_invalid');return {index:i,type:video?'video':'photo',url:instagramCdnUrl(video?m.videoUrl:m.displayUrl),thumbnail:video&&m.displayUrl?instagramCdnUrl(m.displayUrl):null};});
 const date=Date.parse(row.timestamp||'');return {url:expected.url,shortcode:expected.shortcode,username,caption:String(row.caption||'').slice(0,10000),published_at:Number.isFinite(date)?new Date(date).toISOString():null,media};
}
function validateInstagramStoredMedia(value){
 if(!Array.isArray(value)||!value.length||value.length>20)throw Error('instagram_manifest_invalid');
 return value.map((m,index)=>{if(m.index!==index||!['photo','video'].includes(m.type)||!/^[A-Za-z0-9_-]{10,512}$/.test(String(m.file_id||'')))throw Error('instagram_manifest_invalid');if(m.cover!==undefined&&(m.type!=='video'||!/^https:\/\/gtbrkufbsllbosdyogfx\.supabase\.co\/storage\/v1\/object\/public\/radin-graphics\/(?:watermark\/[a-f0-9/-]+|news\/[a-f0-9-]{36}-(?:economic-)?[0-9]+)\.png$/.test(String(m.cover))))throw Error('instagram_cover_invalid');return {index,type:m.type,file_id:m.file_id,...(m.cover?{cover:m.cover}:{})};});
}
const igEscape=v=>String(v||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function instagramPublicationPlan(payload,channel){
 if(instagramBlockedAuthor(payload.source_name)||blockedNewsSource({title:payload.source_name,text:payload.body}))throw Error('blocked_source_policy');
 const media=validateInstagramStoredMedia(payload.instagram_media);const title=cleanInstagramCaption(payload.title),body=cleanInstagramCaption(payload.body);
 if(!title||!body||!/^@[A-Za-z0-9_]{5,32}$/.test(channel))throw Error('instagram_text_invalid');
 const signature=channel.toLowerCase()==='@radinnews'?'📣 @RadinNews| khabarradin.ir':'📣 '+channel;
 const full=[title,body,signature].join('\n\n'),long=Array.from(full).length>950;
 const caption=long?igEscape(title.slice(0,300))+'\n\nادامهٔ متن در پاسخ همین خبر\n\n'+igEscape(signature):igEscape(full);
 const plan=[];let at=0;while(at<media.length){const left=media.length-at,count=left===11?9:Math.min(10,left);const group=media.slice(at,at+count).map(m=>({type:m.type,media:m.file_id,...(m.type==='video'?{supports_streaming:true,...(m.cover?{cover:m.cover}:{})}:{})}));if(at===0)Object.assign(group[0],{caption,parse_mode:'HTML'});
  plan.push(count===1?{method:group[0].type==='video'?'sendVideo':'sendPhoto',body:{[group[0].type==='video'?'video':'photo']:group[0].media,...(at===0?{caption,parse_mode:'HTML'}:{}),...(group[0].type==='video'?{supports_streaming:true,...(group[0].cover?{cover:group[0].cover}:{})}:{})}}:{method:'sendMediaGroup',body:{media:group}});at+=count;
 }
 if(long){const chars=Array.from(full);for(let i=0;i<chars.length;i+=1600)plan.push({method:'sendMessage',body:{text:igEscape(chars.slice(i,i+1600).join('')),parse_mode:'HTML',disable_web_page_preview:true}});}
 return plan;
}

// Whole-attempt safety takes priority over automatically repeating a partial album.
async function publishInstagramAlbum(db,claim,token,{fetcher=fetch}={}){
 const plan=instagramPublicationPlan(claim.payload,claim.destination);let root=null;const all=[];
 for(let i=0;i<plan.length;i++){
  const {error:claimError}=await db.from('instagram_publication_parts').insert({attempt_id:claim.attempt_id,part_index:i,state:'sending'});if(claimError)return {state:'unknown',error:'instagram_part_claim_uncertain',message_id:root};
  let response,result;
  try{response=await fetcher('https://api.telegram.org/bot'+token+'/'+plan[i].method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:claim.destination,...plan[i].body,...(root?{reply_parameters:{message_id:root,allow_sending_without_reply:false}}:{})}),signal:AbortSignal.timeout(45000)});result=await response.json();}catch{return {state:'unknown',error:'instagram_send_uncertain',message_id:root};}
  const messages=Array.isArray(result?.result)?result.result:[result?.result];const expected=plan[i].method==='sendMediaGroup'?plan[i].body.media.length:1;
  if(!response.ok||result?.ok!==true||messages.length!==expected||messages.some(m=>!Number.isSafeInteger(m?.message_id)||m.message_id<=0)){
   const rejected=response.status>=400&&response.status<500&&result?.ok===false;
   const retryable=!root&&rejected&&response.status===429;const state=retryable?'failed':!root&&rejected?'blocked':'unknown';await db.from('instagram_publication_parts').update({state:state==='failed'?'blocked':state,telegram_message_ids:[]}).eq('attempt_id',claim.attempt_id).eq('part_index',i);
   return {state,error:root?'instagram_partial_send':rejected?'instagram_rejected':'instagram_send_uncertain',message_id:root,retryable,retry_seconds:retryable?Math.max(1,Number(result.parameters?.retry_after)||60):60};
  }
  const ids=messages.map(m=>m.message_id);root??=ids[0];all.push(...ids);
  const saved=await db.from('instagram_publication_parts').update({state:'sent',telegram_message_ids:ids}).eq('attempt_id',claim.attempt_id).eq('part_index',i);if(saved.error)return {state:'unknown',error:'instagram_receipt_commit_uncertain',message_id:root};
 }
 return {state:'sent',message_id:root,message_ids:all};
}
// Only an already-published item receives a public site thumbnail. Source files stay private.
async function publishInstagramSiteThumbnail(db,itemId,payload){
 let image=null;
 if(payload.instagram_mode==='poster')image=payload.graphic_url;
 else{
  const {data:job,error}=await db.from('instagram_import_jobs').select('id,actor_id,media').eq('item_id',itemId).maybeSingle();if(error||!job)throw Error('instagram_thumbnail_job_missing');
  const candidate=job.media?.find(m=>m.type==='photo'||m.thumbnail_path),path=candidate?.type==='photo'?candidate.storage_path:candidate?.thumbnail_path;
  if(path){
   if(!path.startsWith('ig/'+job.actor_id+'/'+job.id+'/')||!/^ig\/[0-9]+\/[a-f0-9-]{36}\/[0-9]+(?:-thumb)?\.(?:jpg|png|webp)$/.test(path))throw Error('instagram_thumbnail_path_invalid');
   const {data:file,error}=await db.storage.from('instagram-imports').download(path);if(error||!file||file.size>8*1024*1024)throw Error('instagram_thumbnail_unavailable');
   const dest='instagram-published/'+itemId+'.'+path.split('.').at(-1);const uploaded=await db.storage.from('radin-graphics').upload(dest,file,{contentType:file.type,upsert:true});if(uploaded.error)throw Error('instagram_thumbnail_upload_failed');
   image=db.storage.from('radin-graphics').getPublicUrl(dest).data.publicUrl;
  }
 }
 const saved=await db.from('news_items').update({image_url:image}).eq('id',itemId).eq('published',true);if(saved.error)throw Error('instagram_thumbnail_save_failed');
}

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.0";
export function verifiedJwtClaims(token: string): Record<string,any> {
  try{const part=token.split('.')[1];const encoded=part.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(part.length/4)*4,'=');return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));}catch{return {};}
}
export async function authorizeWebAdmin(db:any,header:string):Promise<{ok:boolean;status:number;actor?:string;user_id?:string;session_id?:string;error?:string}> {
  const token=header.match(/^Bearer\s+(.+)$/i)?.[1]||'';
  if(!token)return {ok:false,status:401,error:'authentication_required'};
  const {data,error}=await db.auth.getUser(token);const user=data?.user;
  if(error||!user?.email_confirmed_at)return {ok:false,status:401,error:'session_invalid'};
  const claims=verifiedJwtClaims(token);
  if(claims.aal!=='aal2')return {ok:false,status:403,error:'admin_second_factor_required'};
  const {data:allowed,error:allowError}=await db.from('web_admin_emails').select('email').eq('email',String(user.email||'').trim().toLowerCase()).eq('active',true).maybeSingle();
  if(allowError||!allowed)return {ok:false,status:403,error:'admin_not_allowed'};
  const {data:valid,error:sessionError}=await db.rpc('validate_web_admin_session',{p_user_id:user.id,p_session_id:claims.session_id||null});
  if(sessionError||valid!==true)return {ok:false,status:401,error:'admin_session_expired'};
  return {ok:true,status:200,actor:'web:'+user.id,user_id:user.id,session_id:claims.session_id};
}
export async function authorizeWorkflow(db:any,req:Request,key:string,secret:string) {
  const bearer=req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]||'';
  if(key&&secret&&bearer===key&&req.headers.get('x-radin-telegram-secret')===secret)return {ok:true,status:200,actor:'telegram',mode:'telegram'};
  const candidate=req.headers.get('x-radin-cron-secret')||'';
  if(candidate){const {data,error}=await db.rpc('verify_radin_cron_secret',{candidate});if(!error&&data===true)return {ok:true,status:200,actor:'scheduler',mode:'cron'};return {ok:false,status:401,error:'invalid_internal_credential'};}
  const admin=await authorizeWebAdmin(db,req.headers.get('authorization')||'');return {...admin,mode:'web'};
}

export type EditorialPayload = { title: string; body: string; category: string; source_name: string; source_type: string; pub_date: string | null; graphic_url: string; original_image_url: string; video_file_id: string | null };
export function editorialText(value: unknown): string { return String(value ?? '').normalize('NFKC').replace(/\u0000/g,'').trim(); }
export function cleanEditorialBody(value: unknown, sourceType: string): string {
  const text=editorialText(value);
  return sourceType==='telegram'?text.replace(/(?<![a-z0-9._-])(?:https?:\/\/)?(?:www\.)?akharinkhabar\.ir(?:\/[^\s<>|]*)?(?![a-z0-9._-])/gi,'').replace(/https?:\/\/[^\s<>]+|(?:www\.)?t\.me\/[^\s<>]+|telegram\.me\/[^\s<>]+/gi,'').replace(/(?<![a-z0-9_])@[a-z0-9_]+/gi,' ').split(/\r?\n/).filter(line=>/[\p{L}\p{N}]/u.test(line)).join('\n').replace(/\n{3,}/g,'\n\n').trim():text;
}
export function canonicalEditorial(item: Record<string, any>): EditorialPayload {
  const source=editorialText(item.source_type);
  const translated=!!item.telegram_translation_language;
  return {title:editorialText(item.rewritten_title||item.title),body:cleanEditorialBody((item.telegram_caption_edited||translated)?(item.rewritten_text||item.original_summary||item.summary||item.title):(item.original_summary||item.summary||item.rewritten_text||item.title),source),category:editorialText(item.category),source_name:editorialText(item.source_name),source_type:source,pub_date:item.pub_date||null,graphic_url:editorialText(item.graphic_image_url),original_image_url:editorialText(item.original_image_url),video_file_id:item.video_file_id||null};
}
export function editorialEscape(value: unknown): string { return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]!)); }
// Compare only leading stand-alone lines, never a body sentence or a later quote.
function withoutRepeatedCaptionHeading(body: string, title: string): string {
  const key=(value:string)=>editorialText(value)
    .replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu,'')
    .replace(/\u200C/gu,' ').replace(/[\u200D\u0640]/gu,'')
    .replace(/ي/gu,'ی').replace(/ك/gu,'ک')
    .replace(/[۰-۹٠-٩]/gu,c=>String(c.charCodeAt(0)-(c<='٩'?0x660:0x6f0)))
    .replace(/^(?:[🔴🔺🔻🟡🟢🔹🔸◀▶📌🟦✅🚨•▪◾][\uFE0E\uFE0F]?\s*)+/u,'').replace(/[\s.:؛،!?؟»”*]+$/u,'')
    .replace(/\s*([:؛،])\s*/gu,'$1').replace(/\s+/gu,' ').trim();
  const heading=key(title);
  if(!heading)return body;
  const lines=body.split(/\r?\n/u);
  let i=0, matched=false;
  while(i<lines.length){
    if(!lines[i].trim()){i++;continue;}
    if(key(lines[i])!==heading)break;
    matched=true;i++;
  }
  return matched?lines.slice(i).join('\n').trimStart():body;
}
// Remove these two known standalone promo lines, never ordinary mentions in the news.
function stripForwardedTelegramPromoLines(value: string, sourceType: string): string {
  if(sourceType!=='telegram')return value;
  return String(value??'').split(/\r?\n/u).filter(line=>{
    const key=line.normalize('NFKC').replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069]/gu,'')
      .replace(/ك/gu,'ک').replace(/ي/gu,'ی')
      .replace(/(?:https?:\/\/|(?:www\.)?t\.me\/)[^\s<>]+/giu,'').trim();
    return !/^پروکسی\s*[|¦]\s*پروکسی\s*[|¦]\s*پروکسی$/u.test(key)
      && !/^✍[\uFE0E\uFE0F\u{1F3FB}-\u{1F3FF}]*\s*Cybex$/iu.test(key);
  }).join('\n').trim();
}
export function editorialCaption(payload: EditorialPayload, channel: string, preview=false): string {
  const publicTitle=preview?payload.title:stripForwardedTelegramPromoLines(payload.title,payload.source_type);
  const title=publicTitle?'<b>'+editorialEscape(publicTitle)+'</b>':'';
  const category=payload.category&&!(payload.source_type==='telegram'&&payload.category==='عمومی')?'🏷️ '+editorialEscape(payload.category):'';
  // Source URLs/names are intentionally omitted from the public caption.
  // The source remains stored internally for audit and traceability.
  const source='';
  const prefix=[preview?'پیش‌نمایش — هنوز منتشر نشده':'',title,category].filter(Boolean).join('\n\n');
  const suffix=preview?'':String(channel).toLowerCase()==='@radinnews'?'📣 @RadinNews| khabarradin.ir':'📣 '+editorialEscape(channel);
  // Clip plain text before escaping, so HTML entities can never be split.
  const budget=preview?3900:980;
  const room=Math.max(0,budget-prefix.length-suffix.length-4);
  const sourceBody=cleanEditorialBody(payload.body,payload.source_type);
  const cleanedBody=preview?sourceBody:withoutRepeatedCaptionHeading(stripForwardedTelegramPromoLines(sourceBody,payload.source_type),publicTitle);
  const characters=Array.from(cleanedBody);
  let low=0,high=characters.length;
  while(low<high){const mid=Math.ceil((low+high)/2);if(editorialEscape(characters.slice(0,mid).join('')).length<=room)low=mid;else high=mid-1;}
  let text=characters.slice(0,low).join('');
  if(text!==cleanedBody&&text.length>1)text=Array.from(text).slice(0,-1).join('')+'…';
  return [prefix,editorialEscape(text),source,suffix].filter(Boolean).join('\n\n');
}
export function editorialPlainPreview(payload: EditorialPayload): string {
  return ['پیش‌نمایش — هنوز منتشر نشده',payload.title,payload.body].filter(Boolean).join('\n\n');
}
export function editorialPublishError(payload: EditorialPayload, channel: string): string | null {
  if(!payload.title||!payload.body)return 'editorial_text_missing';
  if(payload.source_type==='telegram'&&!stripForwardedTelegramPromoLines(payload.title,payload.source_type)&&!stripForwardedTelegramPromoLines(cleanEditorialBody(payload.body,payload.source_type),payload.source_type))return 'editorial_text_missing';
  if(!/^https:\/\//i.test(payload.graphic_url)||!/^https?:\/\//i.test(payload.original_image_url))return 'editorial_graphic_missing';
  if(editorialCaption(payload,channel).replace(/<[^>]+>/g,'').replace(/&(?:amp|lt|gt|quot|#39);/g,'x').length>1024)return 'caption_too_long';
  return null;
}

export function diagnosticSafeMessage(value: unknown): string {
  return String(value??'').replace(/Bearer\s+\S+/gi,'Bearer [redacted]').replace(/(?:sk-|sb_secret_|sbp_)[A-Za-z0-9_-]+/g,'[redacted]').replace(/https:\/\/api\.telegram\.org\/bot[^/\s]+/gi,'https://api.telegram.org/bot[redacted]').replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,'[redacted]').slice(0,500);
}
export async function recordDiagnostic(db: any, event: {trace_id?:string;component:string;operation:string;item_id?:string;user_id?:string;severity?:string;outcome?:string;error_code?:string;error_message?:unknown;duration_ms?:number;metadata?:Record<string,unknown>}) {
  const safe={...event,error_message:event.error_message?diagnosticSafeMessage(event.error_message):null};
  // Metadata is deliberately restricted to known numeric/status values.
  safe.metadata=Object.fromEntries(Object.entries(event.metadata||{}).filter(([key,value])=>/^(attempt|status|revision|retryable|source_commit|count)$/.test(key)&&['string','number','boolean'].includes(typeof value)));
  const {error}=await db.from('app_diagnostic_events').insert(safe);
  if(error)console.error('diagnostic_write_failed',event.component,event.operation);
}
export function classifyOperationError(status: number, code=''): {retryable:boolean;category:string} {
  if(status===429||status>=500||code==='timeout')return {retryable:true,category:status===429?'rate_limit':code==='timeout'?'timeout':'provider_unavailable'};
  return {retryable:false,category:status===401||status===403?'configuration':status===400||code==='content_policy'?'requires_review':'permanent'};
}
export class PipelineError extends Error {
  status: number; retryable: boolean;
  constructor(message:string,status=500){super(message);this.name='PipelineError';this.status=status;this.retryable=classifyOperationError(status).retryable;}
}

const publishCors={"Access-Control-Allow-Origin":"https://amirrivazak66-beep.github.io","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json; charset=utf-8"};
const publishJson=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:publishCors});
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:publishCors});
 if(req.method!=='POST')return publishJson({error:'POST required'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'';
 if(!url||!key)return publishJson({error:'server_configuration_missing'},500);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await authorizeWorkflow(db,req,key,secret);
 if(!auth.ok)return publishJson({error:auth.error},auth.status);
 let body:any;try{const raw=await req.text();if(raw.length>10000)return publishJson({error:'request_too_large'},413);body=JSON.parse(raw);}catch{return publishJson({error:'invalid_json'},400);}
 if(!/^[0-9a-f-]{36}$/i.test(String(body.id||''))||!['publish','publish_text','reject'].includes(body.action))return publishJson({error:'invalid_publication_request'},400);
 if(body.action==='reject'){
  if(auth.mode==='cron')return publishJson({error:'human_action_required'},403);
  const {data,error}=await db.from('news_items').update({review_status:'rejected',scheduled_at:null}).eq('id',body.id).eq('published',false).not('publication_state','in','(claimed,sending,unknown)').select('id').maybeSingle();
  return error||!data?publishJson({error:'story_not_rejectable'},409):publishJson({ok:true,action:'rejected'});
 }
 const scheduled=body.scheduled===true;
 if(scheduled&&auth.mode!=='cron'||!scheduled&&auth.mode==='cron')return publishJson({error:'invalid_publication_mode'},403);
 const {data:claim,error:claimError}=await db.rpc('claim_editorial_publication_v2',{p_item_id:body.id,p_actor:auth.actor,p_scheduled:scheduled,p_expected_revision:Number.isInteger(body.expected_revision)?body.expected_revision:null,p_immediate:body.immediate===true&&auth.mode!=='cron'});
 if(claimError)return publishJson({error:'publication_claim_failed'},503);
 if(claim?.error)return publishJson({error:claim.error,retryable:false},claim.status||409);
 if(!claim?.attempt_id||!claim.payload)return publishJson({error:'publication_claim_failed'},503);
 const trace=claim.trace_id,attempt=claim.attempt_id;
 const finish=async(state:string,code:string|null=null,messageId:number|null=null,retryable=false,retrySeconds=60)=>db.rpc('finish_publication_send',{p_attempt:attempt,p_message_id:messageId,p_state:state,p_error:code,p_retryable:retryable,p_retry_seconds:retrySeconds});
 const textOnly=body.action==='publish_text';
 const validationPayload=textOnly?{...claim.payload,graphic_url:claim.payload.graphic_url||'https://text-only.invalid'}:claim.payload;
 const invalid=editorialPublishError(validationPayload,claim.destination);
 const token=Deno.env.get('BOT_TOKEN')||'';
 if(invalid||!token){await finish('blocked',invalid||'bot_token_missing');return publishJson({error:invalid||'bot_token_missing',trace_id:trace,retryable:false},invalid==='caption_too_long'?413:409);}
 if(claim.payload.source_type==='instagram'&&blockedNewsSource({title:claim.payload.source_name,text:claim.payload.body})){await finish('blocked','blocked_source_policy');return publishJson({error:'blocked_source_policy',retryable:false},409);}
 if(claim.payload.instagram_mode==='original'&&claim.payload.instagram_media){try{instagramPublicationPlan(claim.payload,claim.destination);}catch{await finish('blocked','instagram_manifest_invalid');return publishJson({error:'instagram_manifest_invalid',retryable:false},422);}}
 let watermarkedPublicationPhoto:string|null=null,publicationCover:string|null=null,publicationClaim=claim;
 try{
  if(claim.payload.instagram_mode==='original'&&Array.isArray(claim.payload.instagram_media)){
   const media=[],covers=new Map<string,string>();for(const m of claim.payload.instagram_media){if(m.type==='video'&&m.cover){if(!covers.has(m.cover))covers.set(m.cover,await watermarkAsset(body.id,m.cover));media.push({...m,cover:covers.get(m.cover)});}else media.push(m);}
   publicationClaim={...claim,payload:{...claim.payload,instagram_media:media}};
  }else if(claim.payload.video_file_id){publicationCover=textOnly?claim.payload.original_image_url:await watermarkAsset(body.id,claim.payload.graphic_url);}
  else watermarkedPublicationPhoto=await watermarkAsset(body.id,textOnly?claim.payload.original_image_url:claim.payload.graphic_url);
 }catch{await finish('blocked','template_image_not_ready');return publishJson({error:'template_image_not_ready',retryable:false},409);}
 const {data:started,error:startError}=await db.rpc('start_publication_send',{p_attempt:attempt});
 if(startError||started!==true)return publishJson({error:'publication_start_uncertain',trace_id:trace,retryable:false},409);
 if(claim.payload.instagram_mode==='original'&&claim.payload.instagram_media){
  try{const sent=await publishInstagramAlbum(db,publicationClaim,token);const saved=await finish(sent.state,sent.error||null,sent.message_id||null,sent.retryable===true,sent.retry_seconds||60);if(saved.error||saved.data!==true)return publishJson({ok:false,state:'unknown',error:'receipt_commit_uncertain',retryable:false},202);if(sent.state==='sent'){try{await publishInstagramSiteThumbnail(db,body.id,claim.payload);}catch{await db.from('news_items').update({image_url:null}).eq('id',body.id).eq('published',true);await recordDiagnostic(db,{trace_id:trace,item_id:body.id,component:'publication',operation:'site_thumbnail',error_code:'instagram_thumbnail_unavailable'});}}return publishJson({ok:sent.state==='sent',state:sent.state,error:sent.error,message_id:sent.message_id,trace_id:trace,retryable:sent.retryable===true},sent.state==='sent'?200:sent.state==='unknown'?202:sent.retryable?429:422);}catch{await finish('unknown','instagram_send_uncertain');return publishJson({error:'instagram_send_uncertain',state:'unknown',retryable:false},202);}
 }
 const caption=editorialCaption(validationPayload,claim.destination);
 try{
  const video=claim.payload.video_file_id;const method=video?'sendVideo':'sendPhoto';
  const telegramBody=video?{chat_id:claim.destination,video,cover:publicationCover,caption,parse_mode:'HTML',supports_streaming:true}:{chat_id:claim.destination,photo:watermarkedPublicationPhoto,caption,parse_mode:'HTML'};
  const response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(telegramBody),signal:AbortSignal.timeout(45000)});
  const result=await response.json().catch(()=>null);
  if(response.ok&&result?.ok===true&&Number.isSafeInteger(result.result?.message_id)){
   const messageId=result.result.message_id;const completed=await finish('sent',null,messageId);
   if(completed.error||completed.data!==true){await recordDiagnostic(db,{trace_id:trace,item_id:body.id,component:'publication',operation:'persist_receipt',error_code:'receipt_commit_uncertain'});return publishJson({ok:false,state:'unknown',error:'receipt_commit_uncertain',message_id:messageId,trace_id:trace,retryable:false},202);}
   if(claim.payload.source_type==='instagram'){try{await publishInstagramSiteThumbnail(db,body.id,claim.payload);}catch{await db.from('news_items').update({image_url:null}).eq('id',body.id).eq('published',true);}}
   await db.from('bot_activity').insert({event_type:'published',item_id:body.id,actor:auth.actor,details:{message_id:messageId,revision:claim.revision,trace_id:trace}});
   await recordDiagnostic(db,{trace_id:trace,item_id:body.id,component:'publication',operation:'send',severity:'info',outcome:'success',metadata:{revision:claim.revision}});
   return publishJson({ok:true,message_id:messageId,trace_id:trace,revision:claim.revision});
  }
  // Only an explicit Telegram rejection is a known non-send. Network errors,
  // invalid receipts and 5xx responses cannot be retried safely automatically.
  const explicitRejection=result?.ok===false&&response.status>=400&&response.status<500;
  if(explicitRejection){const retryable=response.status===429;await finish(retryable?'failed':'blocked','telegram_'+response.status,null,retryable,Number(result.parameters?.retry_after)||60);return publishJson({error:'telegram_'+response.status,trace_id:trace,retryable},retryable?429:422);}
  await finish('unknown','telegram_receipt_uncertain');
 }catch{await finish('unknown','telegram_network_uncertain');}
 await recordDiagnostic(db,{trace_id:trace,item_id:body.id,component:'publication',operation:'send',error_code:'publication_unknown'});
 return publishJson({ok:false,state:'unknown',error:'publication_unknown',trace_id:trace,retryable:false},202);
});




