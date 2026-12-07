function videoPersianMarkup(itemId){return {text:'🎬 زیرنویس و ترجمه فارسی',callback_data:'ig:fa:start:'+itemId};}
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

async function prepareInstagramVideo(db,job,media,index,bytes,{fetcher=fetch,download=publicSourceFetch,env=k=>Deno.env.get(k)}={}){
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
 const media=list.map((m,i)=>{const video=m.type==='Video'||m.isVideo===true;if(!video&&!['Image','Sidecar'].includes(m.type||row.type))throw Error('instagram_media_type_invalid');return {index:i,type:video?'video':'photo',url:instagramCdnUrl(video?m.videoUrl:m.displayUrl),thumbnail:video&&m.displayUrl?instagramCdnUrl(m.displayUrl):null,...(video?{audio_url:m.audioUrl?instagramCdnUrl(m.audioUrl):null}:{})};});
 const date=Date.parse(row.timestamp||'');return {url:expected.url,shortcode:expected.shortcode,username,caption:String(row.caption||'').slice(0,10000),published_at:Number.isFinite(date)?new Date(date).toISOString():null,media};
}
function validateInstagramStoredMedia(value){
 if(!Array.isArray(value)||!value.length||value.length>20)throw Error('instagram_manifest_invalid');
 return value.map((m,index)=>{if(m.index!==index||!['photo','video'].includes(m.type)||!/^[A-Za-z0-9_-]{10,512}$/.test(String(m.file_id||'')))throw Error('instagram_manifest_invalid');return {index,type:m.type,file_id:m.file_id};});
}
const igEscape=v=>String(v||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function instagramPublicationPlan(payload,channel){
 if(instagramBlockedAuthor(payload.source_name)||blockedNewsSource({title:payload.source_name,text:payload.body}))throw Error('blocked_source_policy');
 const media=validateInstagramStoredMedia(payload.instagram_media);const title=cleanInstagramCaption(payload.title),body=cleanInstagramCaption(payload.body);
 if(!title||!body||!/^@[A-Za-z0-9_]{5,32}$/.test(channel))throw Error('instagram_text_invalid');
 const full=[title,body,'📣 '+channel].join('\n\n'),long=Array.from(full).length>950;
 const caption=long?igEscape(title.slice(0,300))+'\n\nادامهٔ متن در پاسخ همین خبر\n\n📣 '+igEscape(channel):igEscape(full);
 const plan=[];let at=0;while(at<media.length){const left=media.length-at,count=left===11?9:Math.min(10,left);const group=media.slice(at,at+count).map(m=>({type:m.type,media:m.file_id,...(m.type==='video'?{supports_streaming:true}:{})}));if(at===0)Object.assign(group[0],{caption,parse_mode:'HTML'});
  plan.push(count===1?{method:group[0].type==='video'?'sendVideo':'sendPhoto',body:{[group[0].type==='video'?'video':'photo']:group[0].media,...(at===0?{caption,parse_mode:'HTML'}:{}),...(group[0].type==='video'?{supports_streaming:true}:{})}}:{method:'sendMediaGroup',body:{media:group}});at+=count;
 }
 if(long){const chars=Array.from(full);for(let i=0;i<chars.length;i+=1600)plan.push({method:'sendMessage',body:{text:igEscape(chars.slice(i,i+1600).join('')),parse_mode:'HTML',disable_web_page_preview:true}});}
 return plan;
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

const igProviderJson=async response=>JSON.parse(new TextDecoder().decode(await limitedBody(response,2*1024*1024)));
async function apifyInstagramStart(url,key,maxCharge,{fetcher=fetch}={}){
 const canonical=instagramUrl(url);if(!key||!Number.isFinite(maxCharge)||maxCharge<=0||maxCharge>.05)throw Error('instagram_provider_not_configured');
 const response=await fetcher('https://api.apify.com/v2/acts/apify~instagram-scraper/runs?maxTotalChargeUsd='+maxCharge,{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000),body:JSON.stringify({directUrls:[canonical.url],resultsType:'posts',resultsLimit:1,addParentData:false})});
 const result=await igProviderJson(response);if(!response.ok)throw Error(response.status>=400&&response.status<500?'instagram_provider_rejected':'instagram_provider_start_uncertain');
 if(!/^[A-Za-z0-9]{10,40}$/.test(String(result.data?.id||'')))throw Error('instagram_provider_start_uncertain');return result.data.id;
}
async function apifyInstagramPoll(runId,url,key,{fetcher=fetch}={}){
 if(!/^[A-Za-z0-9]{10,40}$/.test(runId)||!key)throw Error('instagram_provider_not_configured');
 const get=async path=>{const response=await fetcher('https://api.apify.com/v2/'+path,{headers:{authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('instagram_provider_poll_failed');return igProviderJson(response);};
 const {data:run}=await get('actor-runs/'+runId);const cost=run?.usageTotalUsd!==null&&run?.usageTotalUsd!==undefined&&Number.isFinite(Number(run.usageTotalUsd))&&Number(run.usageTotalUsd)>=0?Number(run.usageTotalUsd):null;
 if(['FAILED','TIMED-OUT','ABORTED'].includes(run?.status))return {state:'failed',cost};
 if(run?.status!=='SUCCEEDED')return {state:'pending',cost};
 if(!/^[A-Za-z0-9]{10,40}$/.test(String(run.defaultDatasetId||'')))throw Error('instagram_provider_dataset_invalid');
 const rows=await get('datasets/'+run.defaultDatasetId+'/items?format=json&clean=true&limit=2');
 return {state:'ready',cost,post:normalizeInstagramPost(rows,instagramUrl(url))};
}

const igUuid=v=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(v));
const igRefresh=id=>({inline_keyboard:[[{text:'🔄 وضعیت دریافت اینستاگرام',callback_data:'ig:refresh:'+id}]]});
const igMode=id=>({inline_keyboard:[[{text:'📤 اصل رسانه و کپشن — بدون تغییر گرافیکی',callback_data:'igp:direct:'+id}],[{text:'🏷 واترمارک با تأیید جانمایی',callback_data:'igp:watermark:'+id}],[{text:'🎨 بازتولید پوستر از تصویر و کپشن',callback_data:'igp:design:'+id}]]});
async function instagramSignedImage(db,item){
 if(!item.instagram_import_id)return null;
 const {data:job,error}=await db.from('instagram_import_jobs').select('id,actor_id,media').eq('id',item.instagram_import_id).eq('item_id',item.id).maybeSingle();
 if(error||!job)throw Error('instagram_source_unavailable');
 const m=job.media?.[Number(item.instagram_selected_index||0)],path=m?.type==='photo'?m.storage_path:m?.thumbnail_path;
 if(!path||!String(path).startsWith('ig/'+job.actor_id+'/'+job.id+'/'))throw Error('instagram_poster_image_required');
 const signed=await db.storage.from('instagram-imports').createSignedUrl(path,3600);if(signed.error||!signed.data?.signedUrl)throw Error('instagram_source_unavailable');return signed.data.signedUrl;
}
async function offerInstagramMode(db,telegram,itemId,chatId){
 const {data:item,error}=await db.from('news_items').select('id,title,telegram_chat_id,published,review_status,instagram_media').eq('id',itemId).eq('telegram_chat_id',chatId).maybeSingle();
 if(error||!item||item.published||item.review_status==='rejected'){await telegram('sendMessage',{chat_id:chatId,text:'این خبر دیگر قابل آماده‌سازی نیست، قبلاً منتشر شده یا خواندن آن انجام نشد.'});return false;}
 const hasImage=item.instagram_media.some(m=>m.type==='photo'||m.thumbnail_path);
 await telegram('sendMessage',{chat_id:chatId,text:'📥 دریافت اینستاگرام کامل شد\n'+item.title+'\nتعداد رسانه: '+item.instagram_media.length+'\nروش ادامه را انتخاب کنید. تا انتخاب شما تولید یا انتشار انجام نمی‌شود.'+(!hasImage?'\nاین ویدیو عکسِ کاور ندارد؛ اصل ویدیو و مسیر زیرنویس در دسترس‌اند.':''),reply_markup:{inline_keyboard:[...igMode(itemId).inline_keyboard.filter(row=>hasImage||!row.some(button=>button.callback_data?.startsWith('igp:design:'))),...(item.instagram_media.some(m=>m.type==='video')?[[videoPersianMarkup(itemId)]]:[])]}});
}
function instagramImportAdvice(code){
 if(code==='instagram_content_unavailable')return 'این پست از لینک در دسترس ربات نیست. اگر اجازهٔ استفاده دارید، خودِ عکس یا ویدیو را همراه کپشن به ربات بفرستید.';
 if(code==='instagram_media_link_unavailable')return 'لینک مستقیم رسانه از کار افتاده یا منقضی شده. به‌جای درخواست پولیِ دوباره، فایل اصلی و کپشن را به ربات بفرستید.';
 if(code==='instagram_media_download_busy')return 'سرور رسانه موقتاً پاسخ نداده است. فایل اصلی و کپشن را می‌توانید مستقیم بفرستید.';
 if(code==='instagram_album_bytes_limit'||code==='instagram_media_size_limit')return 'حجم پست برای دریافت فعلی زیاد است. نسخهٔ سبک‌تر فایل و کپشن را مستقیم بفرستید.';
 if(code==='instagram_media_format_invalid'||code==='instagram_media_type_mismatch')return 'فرمت رسانه قابل خواندن نیست. نسخهٔ MP4، JPEG یا PNG و کپشن را مستقیم بفرستید.';
 if(code==='instagram_materialize_failed')return 'رسانه دریافت شد، اما ثبت پیش‌نویس کامل نشد. برای جلوگیری از هزینهٔ تکراری، دریافت تازه آغاز نمی‌شود.';
 if(code==='instagram_private_preview_uncertain')return 'نتیجهٔ تحویل خصوصی نامشخص است. ربات برای جلوگیری از ارسال دوباره، همان فایل را خودکار نمی‌فرستد.';
 return 'دریافت کامل نشد.';
}
function instagramMediaStatus(status,redirected){
 if(redirected)return 'instagram_media_download_failed';
 if(status===404||status===410||status===401||status===403)return 'instagram_media_link_unavailable';
 if(status===429||status>=500)return 'instagram_media_download_busy';
 if(status<200||status>=300)return 'instagram_media_download_failed';
 return null;
}
async function igStoreMedia(db,job,media,index,telegram,botToken,remaining){
 const download=async(url,limit)=>{const checked=instagramCdnUrl(url);const response=await publicSourceFetch(checked,{redirect:'error',signal:AbortSignal.timeout(20000)});
  const statusError=instagramMediaStatus(response.status,response.redirected);if(statusError)throw Error(statusError);
  const bytes=await limitedBody(response,limit).catch(e=>{if(/large|limit/i.test(String(e?.message||'')))throw Error('instagram_media_size_limit');throw e;});
  let mime,ext;if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255){mime='image/jpeg';ext='jpg';}else if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)){mime='image/png';ext='png';}else if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'){mime='image/webp';ext='webp';}else if(String.fromCharCode(...bytes.slice(4,8))==='ftyp'){mime='video/mp4';ext='mp4';}else throw Error('instagram_media_format_invalid');
  return {bytes,mime,ext};};
 const file=await download(media.url,Math.min(remaining,media.type==='video'?40*1024*1024:8*1024*1024));
 if((media.type==='video')!==(file.mime==='video/mp4'))throw Error('instagram_media_type_mismatch');
 let audioInfo=null;if(media.type==='video'){audioInfo=await prepareInstagramVideo(db,job,media,index,file.bytes);file.bytes=audioInfo.bytes;}
 const storagePath='ig/'+job.actor_id+'/'+job.id+'/'+index+'.'+file.ext;
 const saved=await db.storage.from('instagram-imports').upload(storagePath,file.bytes,{contentType:file.mime,upsert:true});if(saved.error)throw Error('instagram_media_storage_failed');
 let thumb=null,thumbBytes=0;
 if(media.type==='video'&&media.thumbnail&&remaining>file.bytes.length+100){
  try{
   const image=await download(media.thumbnail,Math.min(5*1024*1024,remaining-file.bytes.length));
   if(image.mime!=='video/mp4'){
    const path='ig/'+job.actor_id+'/'+job.id+'/'+index+'-thumb.'+image.ext;
    const r=await db.storage.from('instagram-imports').upload(path,image.bytes,{contentType:image.mime,upsert:true});
    if(!r.error){thumb=path;thumbBytes=image.bytes.length;}
   }
  }catch{ /* an unavailable optional cover cannot discard a valid video */ }
 }
 const form=new FormData();form.append('chat_id',String(job.actor_id));form.append('caption','اسلاید '+(index+1)+' از '+job.post.media.length+' — پیش‌نمایش خصوصی؛ منتشر نشده');form.append(media.type,new Blob([file.bytes],{type:file.mime}),index+'.'+file.ext);
 let response,result;
 try{response=await fetch('https://api.telegram.org/bot'+botToken+'/'+(media.type==='video'?'sendVideo':'sendPhoto'),{method:'POST',body:form,signal:AbortSignal.timeout(20000)});result=await response.json();}catch{throw Error('instagram_private_preview_uncertain');}
 const fileId=media.type==='video'?result.result?.video?.file_id:result.result?.photo?.at(-1)?.file_id;
 if(!response.ok||result?.ok!==true||!fileId)throw Error(response.status>=400&&response.status<500&&result?.ok===false?'instagram_private_preview_failed':'instagram_private_preview_uncertain');

 return {index,type:media.type,file_id:fileId,storage_path:storagePath,thumbnail_path:thumb,bytes:file.bytes.length+thumbBytes,...(audioInfo?{audio_status:audioInfo.audio_status}:{})};
}
async function processInstagramImport({db,jobId,telegram,botToken,providerKey}){
 const deadline=Date.now()+110000;
 const send=(chat,text,markup)=>telegram('sendMessage',{chat_id:chat,text,...(markup?{reply_markup:markup}:{})});let job;
 try{
  const {data:settings,error:configError}=await db.from('instagram_import_settings').select('*').eq('id',true).single();if(configError||!settings?.enabled||!providerKey)return;
  const read=await db.from('instagram_import_jobs').select('*').eq('id',jobId).maybeSingle();job=read.data;if(read.error||!job||!['queued','submitted','ready'].includes(job.state))return;
  if(job.state==='queued'){
   const claimed=await db.from('instagram_import_jobs').update({state:'submitting',updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','queued').select('id').maybeSingle();if(claimed.error||!claimed.data)return;
   const runId=await apifyInstagramStart(job.source_url,providerKey,Number(settings.max_charge_usd));
   const saved=await db.from('instagram_import_jobs').update({state:'submitted',run_id:runId}).eq('id',job.id).eq('state','submitting');if(saved.error)throw Error('instagram_run_receipt_uncertain');job={...job,state:'submitted',run_id:runId};
  }
  if(job.state==='submitted'&&!job.post){
   const polled=await apifyInstagramPoll(job.run_id,job.source_url,providerKey);
   if(polled.state==='pending')return; // The gated scheduler polls the same run; it never submits a new paid request.
   if(polled.state==='failed'){await db.from('instagram_import_jobs').update({provider_cost_usd:polled.cost}).eq('id',job.id);throw Error('instagram_provider_run_failed');}
   const saved=await db.from('instagram_import_jobs').update({post:polled.post,provider_cost_usd:polled.cost}).eq('id',job.id).eq('state','submitted');if(saved.error)throw Error('instagram_post_save_failed');job.post=polled.post;
  }
  if(job.state==='submitted'){
   const claimed=await db.from('instagram_import_jobs').update({state:'processing',updated_at:new Date().toISOString()}).eq('id',job.id).eq('state','submitted').select('id').maybeSingle();if(claimed.error||!claimed.data)return;
   const media=job.media||[];let total=media.reduce((s,m)=>s+Number(m.bytes||0),0);const until=deadline-60000;
   for(let i=media.length;i<job.post.media.length;i++){
    if(Date.now()>until){await db.from('instagram_import_jobs').update({state:'submitted',media}).eq('id',job.id).eq('state','processing');await send(job.actor_id,'بخشی از رسانه‌ها دریافت شد؛ برای ادامهٔ همان دریافت «وضعیت» را بزنید.',igRefresh(job.id));return;}
    const stored=await igStoreMedia(db,job,job.post.media[i],i,telegram,botToken,80*1024*1024-total);total+=stored.bytes;if(total>80*1024*1024)throw Error('instagram_album_bytes_limit');media.push(stored);
    const saved=await db.from('instagram_import_jobs').update({media}).eq('id',job.id).eq('state','processing');if(saved.error)throw Error('instagram_media_progress_uncertain');
   }
   const caption=cleanInstagramCaption(job.manual_caption||job.post.caption);
   const state=caption.length>=12?'ready':'awaiting_caption';const saved=await db.from('instagram_import_jobs').update({state,media}).eq('id',job.id).eq('state','processing');if(saved.error)throw Error('instagram_manifest_save_failed');job={...job,state,media};
   if(state==='awaiting_caption'){const prompt=await send(job.actor_id,'این محتوا کپشن کافی ندارد. متن خبر را در پاسخ به همین پیام بفرستید؛ متن یا ادعای تازه‌ای خودکار ساخته نمی‌شود.',{force_reply:true,selective:true});if(prompt.result?.ok)await db.from('instagram_import_jobs').update({caption_prompt_message_id:prompt.result.result.message_id}).eq('id',job.id);return;}
  }
  if(job.state==='ready'){
   const text=cleanInstagramCaption(job.manual_caption||job.post.caption);if(blockedNewsSource({title:job.post.username,text}))throw Error('blocked_source_policy');
   const first=job.media.find(m=>m.type==='photo'||m.thumbnail_path);let coverUrl=null;
   if(first){const signed=await db.storage.from('instagram-imports').createSignedUrl(first.thumbnail_path||first.storage_path,3600);if(signed.error||!signed.data?.signedUrl)throw Error('instagram_source_unavailable');coverUrl=signed.data.signedUrl;}
   const title=text.split(/\n/)[0].slice(0,160);const {data:itemId,error}=await db.rpc('materialize_instagram_import',{p_job:job.id,p_title:title,p_body:text,p_image:coverUrl});if(error||!itemId)throw Error('instagram_materialize_failed');await offerInstagramMode(db,telegram,itemId,job.actor_id);
  }
 }catch(e){if(!job)return;const code=String(e?.message||'instagram_import_failed');const uncertain=job.state==='queued'&&!/provider_rejected|not_configured/.test(code)||/uncertain/.test(code);await db.from('instagram_import_jobs').update({state:uncertain?'unknown':'failed',error_code:/^[a-z_]+$/.test(code)?code:'instagram_import_failed'}).eq('id',job.id).neq('state','complete');await send(job.actor_id,code.startsWith('instagram_audio_')?'دریافت صدا کامل نشد؛ برای جلوگیری از تحویل ویدیوی بی‌صدا، پردازش متوقف شد. خبر منتشر نشده است.':code==='blocked_source_policy'?'این محتوا به منبع ممنوع منتسب است و وارد صف نشد.':instagramImportAdvice(code)+' خبر منتشر نشده و دریافت پولی خودکار تکرار نمی‌شود.',igRefresh(job.id));}
}

// Server-side only. No cached authorization: revocation applies on the next update.
function assistantId(value){
 const id=String(value||'').trim().replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
 return /^[1-9][0-9]{0,15}$/.test(id)&&Number.isSafeInteger(Number(id))?id:null;
}
async function activeAssistantIds(db){
 const {data,error}=await db.from('telegram_assistants').select('telegram_user_id').eq('active',true);
 if(error)throw new Error('assistant_access_lookup_failed');
 return (data||[]).map(row=>assistantId(row.telegram_user_id)).filter(Boolean);
}

import {createClient} from 'npm:@supabase/supabase-js@2.57.0';
const igJson=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return igJson({error:'POST required'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',secret=Deno.env.get('TELEGRAM_WEBHOOK_SECRET')||'',providerKey=Deno.env.get('APIFY_API_TOKEN')||'',botToken=Deno.env.get('BOT_TOKEN')||'';
 if(!url||!key)return igJson({error:'server_configuration_missing'},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const bearer=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'')||'',cron=req.headers.get('x-radin-cron-secret')||'';
 let allowed=Boolean(key&&secret&&bearer===key&&req.headers.get('x-radin-telegram-secret')===secret);
 if(!allowed&&cron){const {data,error}=await db.rpc('verify_radin_cron_secret',{candidate:cron});allowed=!error&&data===true;}
 if(!allowed)return igJson({error:'Unauthorized'},401);
 if(req.headers.get('x-radin-config-check')==='cloudinary'){
  const cloud=(Deno.env.get('CLOUDINARY_CLOUD_NAME')||'').trim(),api=(Deno.env.get('CLOUDINARY_API_KEY')||'').trim(),sec=(Deno.env.get('CLOUDINARY_API_SECRET')||'').trim();
  const configured={cloud_name:Boolean(cloud),api_key:Boolean(api),api_secret:Boolean(sec)};
  if(!Object.values(configured).every(Boolean))return igJson({ok:false,configured,valid:false,reason:'missing_configuration'});
  if(!/^[a-z0-9_-]{1,100}$/i.test(cloud)||!/^\d{5,30}$/.test(api)||!/^[\x21-\x7e]{5,200}$/.test(sec))return igJson({ok:false,configured,valid:false,reason:'invalid_configuration_format',invalid_fields:{cloud_name:!/^[a-z0-9_-]{1,100}$/i.test(cloud),api_key:!/^\d{5,30}$/.test(api),api_secret:!/^[\x21-\x7e]{5,200}$/.test(sec)}});
  try{
   const response=await fetch('https://api.cloudinary.com/v1_1/'+encodeURIComponent(cloud)+'/usage',{headers:{authorization:'Basic '+btoa(api+':'+sec)},redirect:'error',signal:AbortSignal.timeout(10000)});
   const status=response.status;await response.body?.cancel();
   return igJson({ok:response.ok,configured,valid:response.ok,provider_status:status});
  }catch{return igJson({ok:false,configured,valid:null,reason:'connection_failed'});}
 }
 if(req.headers.get('x-radin-config-check')==='instagram'){
  let valid:boolean|null=null,status:number|null=null;
  if(providerKey.trim()){try{const response=await fetch('https://api.apify.com/v2/users/me',{headers:{authorization:'Bearer '+providerKey.trim()},redirect:'error',signal:AbortSignal.timeout(10000)});status=response.status;valid=response.ok;await response.body?.cancel();}catch{valid=null;}}
  return igJson({ok:true,provider_configured:Boolean(providerKey.trim()),bot_configured:Boolean(botToken.trim()),provider_valid:valid,provider_status:status});
 }
 if(req.headers.get('x-radin-config-check')==='instagram_audio'){
  let input:any;try{input=await req.json();}catch{return igJson({error:'invalid_json'},400);}
  if(!/^[a-f0-9-]{36}$/i.test(String(input.job_id||'')))return igJson({error:'invalid_job'},400);
  const {data:source,error}=await db.from('instagram_import_jobs').select('id,actor_id,run_id,source_url,item_id').eq('id',input.job_id).maybeSingle();
  if(error||!source?.run_id||!/^[A-Za-z0-9]{10,40}$/.test(source.run_id))return igJson({error:'source_unavailable'},404);
  try{
   const get=async(path:string)=>{const response=await fetch('https://api.apify.com/v2/'+path,{headers:{authorization:'Bearer '+providerKey},redirect:'error',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('provider_read_failed');return JSON.parse(new TextDecoder().decode(await limitedBody(response,2*1024*1024)));};
   const run=await get('actor-runs/'+source.run_id),ds=run.data?.defaultDatasetId;if(!/^[A-Za-z0-9]{10,40}$/.test(ds||''))throw Error('dataset_invalid');
   const rows=await get('datasets/'+ds+'/items?format=json&clean=true&limit=2');
   if(input.prepare===true){
    const index=Number(input.index||0);if(!Number.isInteger(index)||index<0||index>=20)return igJson({error:'invalid_index'},400);
    if(source.item_id){const {data:item,error:ie}=await db.from('news_items').select('published,publication_state').eq('id',source.item_id).maybeSingle();if(ie||!item||item.published||['claimed','sending','unknown','sent'].includes(item.publication_state))return igJson({error:'item_not_repairable'},409);}
    const post=normalizeInstagramPost(rows,instagramUrl(source.source_url)),media=post.media[index];if(media?.type!=='video')return igJson({error:'video_required'},400);
    const response=await publicSourceFetch(media.url,{redirect:'error',signal:AbortSignal.timeout(20000)});if(!response.ok||response.redirected)throw Error('source_download_failed');
    const bytes=await limitedBody(response,40*1024*1024),prepared=await prepareInstagramVideo(db,source,media,index,bytes);
    if(!prepared.audio_storage_path)return igJson({ok:true,audio_status:prepared.audio_status});
    const signed=await db.storage.from('instagram-imports').createSignedUrl(prepared.audio_storage_path,3600);if(signed.error)throw Error('storage_unavailable');
    let fileId=null;
    if(input.send_preview===true){
     const owners=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462'];const staff=[...owners,...await activeAssistantIds(db)];if(!staff.includes(String(source.actor_id)))return igJson({error:'staff_access_revoked'},403);
     const form=new FormData();form.append('chat_id',String(source.actor_id));form.append('video',new Blob([prepared.bytes],{type:'video/mp4'}),'restored-audio.mp4');form.append('supports_streaming','true');form.append('caption','🎞 نسخهٔ اصلاح‌شده با صدای اصلی — پیش‌نمایش خصوصی؛ منتشر نشده است.');
     const sent=await fetch('https://api.telegram.org/bot'+botToken+'/sendVideo',{method:'POST',body:form,signal:AbortSignal.timeout(30000)}),result=await sent.json();fileId=result.result?.video?.file_id;if(!sent.ok||!result.ok||!fileId)throw Error('instagram_audio_private_preview_failed');
    }
    return igJson({ok:true,audio_status:prepared.audio_status,storage_path:prepared.audio_storage_path,url:signed.data.signedUrl,bytes:prepared.bytes.length,...(fileId?{file_id:fileId}:{})});
   }
   return igJson({error:'prepare_required'},400);
  }catch(e){return igJson({error:/^instagram_audio_[a-z_]+$/.test(String(e?.message||''))?e.message:'audio_source_inspection_failed'},502);}
 }
 if(!providerKey||!botToken)return igJson({ok:true,idle:true,reason:'instagram_provider_not_configured'});
 const {data:config,error}=await db.from('instagram_import_settings').select('enabled').eq('id',true).single();if(error)return igJson({error:'instagram_settings_unavailable'},503);if(!config?.enabled)return igJson({ok:true,idle:true});
 let body:any={};try{const text=await req.text();if(text.length>1000)return igJson({error:'request_too_large'},413);body=JSON.parse(text);}catch{return igJson({error:'invalid_json'},400);}
 let query=db.from('instagram_import_jobs').select('id,actor_id').in('state',['queued','submitted','ready']).order('created_at',{ascending:true}).limit(1);
 if(body.job_id){if(!/^[a-f0-9-]{36}$/i.test(body.job_id))return igJson({error:'invalid_job'},400);query=query.eq('id',body.job_id);}
 const {data:jobs,error:readError}=await query;if(readError)return igJson({error:'instagram_queue_unavailable'},503);const job=jobs?.[0];if(!job)return igJson({ok:true,idle:true});
 const owners=[...(Deno.env.get('ADMIN_USER_IDS')||'').split(','),'9129058355','269401462'];let staff;try{staff=[...owners,...await activeAssistantIds(db)];}catch{return igJson({error:'staff_access_unavailable'},503);}
 if(!staff.includes(String(job.actor_id))){await db.from('instagram_import_jobs').update({state:'cancelled',error_code:'staff_access_revoked'}).eq('id',job.id);return igJson({ok:true,cancelled:true});}
 const telegram=async(method:string,payload:any)=>{const response=await fetch('https://api.telegram.org/bot'+botToken+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});return {response,result:await response.json()};};
 EdgeRuntime.waitUntil(processInstagramImport({db,jobId:job.id,telegram,botToken,providerKey}).catch(()=>console.error('instagram_import_task_interrupted')));
 return igJson({ok:true,accepted:true},202);
});
