export function trialBrandColor(value){return /^#[a-f0-9]{6}$/i.test(String(value).trim())?String(value).trim().toUpperCase():null;}
export function trialBrandTag(value){const tag=String(value||'').trim();return /^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(tag)?tag:null;}
export function trialLogoType(bytes){
 if(bytes.length<24||bytes.length>1048576)return null;
 if([137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))return {mime:'image/png',ext:'png'};
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return {mime:'image/jpeg',ext:'jpg'};
 if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return {mime:'image/webp',ext:'webp'};
 return null;
}
const brandBase64=bytes=>{let out='';for(let i=0;i<bytes.length;i+=0x8000)out+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(out);};
export async function loadTrialBrand(db,chatId,staffIds=[]){
 const id=String(chatId||'');if(!/^[1-9][0-9]*$/.test(id)||staffIds.map(String).includes(id))return null;
 const {data:trial,error:trialError}=await db.from('telegram_trial_accounts').select('telegram_user_id,phone_verified_at').eq('chat_id',id).maybeSingle();
 if(trialError)throw new Error('brand_account_lookup_failed');if(!trial?.phone_verified_at)return null;
 const {data:assistant,error:staffError}=await db.from('telegram_assistants').select('active').eq('telegram_user_id',trial.telegram_user_id).eq('active',true).maybeSingle();
 if(staffError)throw new Error('brand_staff_lookup_failed');if(assistant?.active)return null;
 const {data:profile,error}=await db.from('telegram_brand_profiles').select('telegram_user_id,step,logo_path,primary_color,channel_tag,updated_at').eq('telegram_user_id',trial.telegram_user_id).eq('chat_id',id).maybeSingle();
 if(error||profile?.step!=='ready'||!trialBrandColor(profile.primary_color)||!trialBrandTag(profile.channel_tag)||!String(profile.logo_path).startsWith('telegram/'+trial.telegram_user_id+'/'))throw new Error('trial_brand_setup_required');
 const {data:logo,error:logoError}=await db.storage.from('telegram-brand-assets').download(profile.logo_path);
 if(logoError||!logo||logo.size>1048576)throw new Error('brand_logo_unavailable');
 const bytes=new Uint8Array(await logo.arrayBuffer()),type=trialLogoType(bytes);if(!type)throw new Error('brand_logo_invalid');
 return {...profile,logoData:'data:'+type.mime+';base64,'+brandBase64(bytes)};
}
export async function handleTrialBrandSetup({db,telegram,message,userId,botToken}){
 const chatId=message.chat?.id;if(message.chat?.type!=='private'||String(chatId)!==String(userId))return false;
 const text=String(message.text||'').trim(),command=text.split(/\s+/)[0].split('@')[0];
 const reset=command==='/brand'||text==='🎨 برند من';
 if(!reset&&['/help','/panel','/categories'].includes(command)||!reset&&['👤 حساب کاربری','💬 پشتیبانی','ℹ️ راهنما و قوانین'].includes(text))return false;
 const send=text=>telegram('sendMessage',{chat_id:chatId,text});
 let {data:profile,error}=await db.from('telegram_brand_profiles').select('*').eq('telegram_user_id',userId).eq('chat_id',chatId).maybeSingle();
 if(error){await send('خواندن برند انجام نشد؛ دوباره تلاش کنید.');return true;}
 const save=async fields=>{const r=await db.from('telegram_brand_profiles').upsert({telegram_user_id:Number(userId),chat_id:Number(chatId),...fields,updated_at:new Date().toISOString()},{onConflict:'telegram_user_id'});if(r.error)throw new Error('brand_save_failed');};
 try{
  if(!profile||reset){await save({step:'logo'});await send('🎨 برند اختصاصی شما\n۱ از ۳ — لوگوی خود را به‌صورت عکس یا فایل PNG/JPEG/WebP بفرستید؛ حداکثر ۱ مگابایت. فایل PNG شفاف بهترین نتیجه را دارد.\nخروجی خبرهای جدید با برند شما و بدون لوگو و قالب رادین ساخته می‌شود.');return true;}
  if(profile.step==='ready')return false;
  if(profile.step==='logo'){
   const media=message.document||message.photo?.at(-1);
   if(!media?.file_id||Number(media.file_size||0)>1048576){await send('لوگو را به‌صورت عکس یا فایل PNG/JPEG/WebP تا ۱ مگابایت ارسال کنید.');return true;}
   const file=await telegram('getFile',{file_id:media.file_id});const path=String(file.result?.result?.file_path||'');
   if(!file.response.ok||!file.result?.ok||!/^[-A-Za-z0-9_/]+\.(?:png|jpe?g|webp)$/i.test(path))throw new Error('logo_download_failed');
   const response=await fetch('https://api.telegram.org/file/bot'+botToken+'/'+path,{signal:AbortSignal.timeout(15000),redirect:'error'});
   if(!response.ok||Number(response.headers.get('content-length')||0)>1048576)throw new Error('logo_download_failed');
   const reader=response.body.getReader();let size=0;const chunks=[];
   try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>1048576)throw new Error('logo_too_large');chunks.push(part.value);}}finally{await reader.cancel().catch(()=>{});}
   const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.length;}
   const type=trialLogoType(bytes);if(!type){await send('فرمت فایل لوگو معتبر نیست؛ PNG، JPEG یا WebP بفرستید.');return true;}
   const logoPath='telegram/'+userId+'/'+crypto.randomUUID()+'.'+type.ext;
   const uploaded=await db.storage.from('telegram-brand-assets').upload(logoPath,bytes,{contentType:type.mime,upsert:false});if(uploaded.error)throw new Error('logo_upload_failed');
   await save({step:'color',logo_path:logoPath});await send('✅ لوگو ثبت شد.\n۲ از ۳ — کد رنگ سازمانی را بفرستید؛ نمونه: #1C39BB');return true;
  }
  if(profile.step==='color'){
   const color=trialBrandColor(text);if(!color){await send('کد رنگ باید ۶ رقم با # باشد؛ نمونه: #1C39BB');return true;}
   await save({step:'channel',primary_color:color});await send('✅ رنگ ثبت شد.\n۳ از ۳ — تگ کانال خود را بفرستید؛ نمونه: @YourChannel\nاین تگ امضای گرافیک و کپشن است و به ربات مجوز انتشار در کانال نمی‌دهد.');return true;
  }
  const tag=trialBrandTag(text);if(!tag){await send('تگ کانال را با @ و حروف انگلیسی وارد کنید؛ نمونه: @YourChannel');return true;}
  await save({step:'ready',channel_tag:tag});await send('✅ برند شما آماده است.\nاز این پس خبرهای جدید با لوگو، رنگ و تگ '+tag+' ساخته می‌شوند. حالا خبر را بفرستید.\nبرای تغییر برند، /brand را بزنید.');return true;
 }catch{await send('ثبت برند انجام نشد؛ فایل یا پیام را دوباره بفرستید.');return true;}
}
const brandEscape=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function buildTrialBrandSvg({brand,imageData,title,summary='',height=1350}){
 const escape=brandEscape,color=trialBrandColor(brand.primary_color),tag=trialBrandTag(brand.channel_tag);
 if(!color||!tag||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(brand.logoData)||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageData))throw new Error('brand_render_invalid');
 const wrap=(value,limit)=>{const result=[];let line='';for(const token of String(value).replace(/\s+/g,' ').trim().split(' ')){for(const word of token.match(new RegExp('.{1,'+limit+'}','gu'))||[]){if((line+' '+word).trim().length>limit){if(line)result.push(line);line=word;}else line=(line+' '+word).trim();}}if(line)result.push(line);return result;};
 let font=64,lines=wrap(title,26);while(lines.length*font*1.45>340&&font>32){font-=2;lines=wrap(title,Math.floor(1700/font));}if(lines.length*font*1.45>340)throw new Error('brand_title_too_long');
 const photoHeight=height===1920?900:650,headlineTop=photoHeight+205;
 const bodyLines=wrap(summary,45);if(bodyLines.length>5)throw new Error('brand_summary_too_long');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="'+height+'" viewBox="0 0 1080 '+height+'"><rect width="1080" height="'+height+'" fill="#101722"/><rect width="1080" height="170" fill="#fff"/><rect y="164" width="1080" height="8" fill="'+color+'"/><image href="'+escape(brand.logoData)+'" x="850" y="20" width="170" height="125" preserveAspectRatio="xMidYMid meet"/><text x="65" y="100" font-family="Arial" font-size="38" fill="#101722">'+escape(tag)+'</text><svg x="0" y="172" width="1080" height="'+photoHeight+'"><image href="'+escape(imageData)+'" width="1080" height="'+photoHeight+'" preserveAspectRatio="xMidYMid slice"/></svg><rect x="980" y="'+(headlineTop-20)+'" width="24" height="70" rx="6" fill="'+color+'"/>'+lines.map((line,i)=>'<text x="950" y="'+(headlineTop+font+i*font*1.45)+'" text-anchor="end" direction="rtl" font-family="Vazirmatn" font-size="'+font+'" font-weight="900" fill="#fff">'+escape(line)+'</text>').join('')+(height===1920?bodyLines.map((line,i)=>'<text x="980" y="'+(1570+i*46)+'" text-anchor="end" direction="rtl" font-family="Vazirmatn" font-size="34" fill="#e1e6ed">'+escape(line)+'</text>').join(''):'')+'<rect x="0" y="'+(height-110)+'" width="1080" height="110" fill="'+color+'"/><rect x="60" y="'+(height-90)+'" width="960" height="65" rx="16" fill="#101722"/><text x="540" y="'+(height-44)+'" text-anchor="middle" font-family="Arial" font-size="34" fill="#fff">'+escape(tag)+'</text></svg>';
}
