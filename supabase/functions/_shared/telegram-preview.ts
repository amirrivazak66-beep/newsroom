import { ensureMediaWatermark } from './media-watermark.mjs';
import { editorialPlainPreview, editorialPublishError } from './editorial.ts';
export function editorialPreviewKeyboard(itemId:string,revision:number,canPublish:boolean,quality:string|null=null){
 const rows:any[]=[
  [{text:'✏️ ویرایش تیتر',callback_data:'edit:headline:'+itemId},{text:'📝 ویرایش کپشن',callback_data:'edit:caption:'+itemId}],
  [{text:'🎨 ویرایش تصویر AI (پولی)',callback_data:'edit:graphic:'+itemId}]
 ];
 rows.push([{text:'🖼 پوستر اقتصادی',callback_data:'regenerate:'+itemId+':economic'},{text:'✨ پوستر خلاقانه AI (پولی)',callback_data:'regenerate:'+itemId+':creative'}]);
 if(canPublish){rows.push([{text:'📅 تاریخ و ساعت انتشار',callback_data:'ns:open:'+itemId+':'+revision}]);rows.push([{text:'✅ تأیید برای صف',callback_data:'approve:'+itemId+':'+revision}]);rows.push([{text:'✅ انتشار در کانال',callback_data:'publish:'+itemId+':'+revision},{text:'🗑 رد خبر',callback_data:'reject:'+itemId+':'+revision}]);}
 if(quality==='review')rows.unshift([{text:'🔄 بازتولید پوستر',callback_data:'regenerate:'+itemId}]);
 rows.push([{text:'📊 اینفوگرافیک خلاقانه AI',callback_data:'insta:export:'+itemId+':i'}]);rows.push([{text:'📥 بسته اینستاگرام',callback_data:'insta:export:'+itemId}]);return {inline_keyboard:rows};
}
export async function deliverEditorialPreview(db:any,itemId:string,chatId:number|string,botToken:string,canPublish:boolean,existingMessageId:number|null=null){
 const {data:item,error}=await db.from('news_items').select('id,published,review_status,graphic_quality_status,poster_style,telegram_preview_message_id,telegram_generate_graphic,instagram_processing_choice,instagram_import_id,economic_image_layout').eq('id',itemId).maybeSingle();
 if(error||!item||item.published||item.review_status==='rejected')throw new Error('preview_story_unavailable');
 await ensureMediaWatermark(db,itemId);
 const sealed=await db.rpc('seal_editorial_version',{p_item_id:itemId});
 if(sealed.error||!sealed.data?.payload)throw new Error('preview_snapshot_unavailable');
 const {payload,revision,trace_id}=sealed.data;
 const invalid=editorialPublishError(payload,'@radinnews');
 const originalAlbum=payload.instagram_mode==='original'&&Array.isArray(payload.instagram_media);
 const hasVideoCover=Boolean(payload.video_file_id)||(originalAlbum&&payload.instagram_media.some((m:any)=>m.type==='video'&&m.cover===payload.graphic_url));
 const footer=(originalAlbum?'\n'+(item.instagram_processing_choice==='poster'?'🎨 پوستر بازتولیدشده؛ ':item.instagram_processing_choice==='watermark'?'🏷 واترمارک در نوار امن؛ ':'📚 بازنشر اصل ')+payload.instagram_media.length+' رسانه'+(item.instagram_processing_choice==='poster'?'':hasVideoCover?'؛ همراه کاور ویدئو':'؛ بدون ساخت پوستر'):item.poster_style==='economic'?'\n🖼 پوستر اقتصادی؛ بدون تصویرسازی پولی AI':'')+'\n\nنسخه '+revision+' • پیگیری '+String(trace_id).slice(0,8)+(item.graphic_quality_status==='review'?'\n⚠️ پوستر نیاز به تأیید کیفیت مدیر دارد.':'')+(invalid==='caption_too_long'?'\n⚠️ متن برای انتشار باید کوتاه‌تر شود.':'');
 const content=editorialPlainPreview(payload);const photo=!originalAlbum&&!!payload.graphic_url;
 const limit=photo?950:3900;const text=(content.length>limit?content.slice(0,limit-45)+'\n… پیش‌نمایش کوتاه شده؛ متن را ویرایش کنید.':content)+footer;
 const markup=editorialPreviewKeyboard(itemId,revision,canPublish&&!invalid,item.graphic_quality_status);
 if(canPublish&&!hasVideoCover&&!originalAlbum&&!item.instagram_import_id&&payload.original_image_url&&payload.graphic_url){
   const table=item.poster_style==='economic'&&item.economic_image_layout==='text_table';
   if(table){
     for(const row of markup.inline_keyboard)for(const button of row)if(button.callback_data==='regenerate:'+itemId+':economic'){
       button.text='🖼 برگشت به پوستر اقتصادی معمولی';button.callback_data='tcover:'+itemId+':s:'+revision;
     }
   }else markup.inline_keyboard.splice(3,0,[{text:'🧾 عکس متنی / جدول',callback_data:'tcover:'+itemId+':t:'+revision}]);
   if(table&&/^https:\/\/gtbrkufbsllbosdyogfx\.supabase\.co\/storage\/v1\/object\/public\/(?:news-media|radin-graphics)\/[a-zA-Z0-9._/-]+$/.test(payload.original_image_url)){
     markup.inline_keyboard.splice(3,0,[{text:'🔎 باز کردن عکس اصلی',url:payload.original_image_url}]);
   }
 }
 if(hasVideoCover)for(const row of markup.inline_keyboard)for(const button of row){if(button.callback_data==='regenerate:'+itemId+':economic')button.text='🎬 کاور اقتصادی';if(button.callback_data==='regenerate:'+itemId+':creative')button.text='✨ کاور خلاقانه AI (پولی)';if(button.callback_data==='edit:graphic:'+itemId)button.text='🎨 ویرایش کاور AI (پولی)';}
 if(originalAlbum&&!hasVideoCover){markup.inline_keyboard=markup.inline_keyboard.filter((row:any[])=>!row.some(button=>/^(?:regenerate:|edit:graphic:)/.test(button.callback_data||'')));markup.inline_keyboard.push([{text:'🎨 ساخت پوستر از همین خبر',callback_data:'ig:mode:'+itemId+':poster'}]);}
 if(originalAlbum&&['direct','watermark','poster'].includes(item.instagram_processing_choice)){markup.inline_keyboard=markup.inline_keyboard.map((row:any[])=>row.filter(b=>!/^edit:headline:/.test(b.callback_data||''))).filter((row:any[])=>row.length);markup.inline_keyboard.push([{text:'↩️ اصل رسانه، واترمارک یا طراحی پوستر',callback_data:'igp:menu:'+itemId}]);}
 const post=async(method:string,body:any)=>{
  const response=await fetch('https://api.telegram.org/bot'+botToken+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const result=await response.json().catch(()=>({}));return {ok:response.ok&&result.ok===true,result};
 };
 let sent:any=null;const messageId=existingMessageId||item.telegram_preview_message_id;
 if(hasVideoCover&&payload.graphic_url&&!messageId){const cover=await post('sendPhoto',{chat_id:chatId,photo:payload.graphic_url,caption:'🎬 پیش‌نمایش کاور ویدئو — '+(item.poster_style==='economic'?'اقتصادی':'خلاقانه AI')+'\n'+payload.title+'\nهنوز منتشر نشده است.'});if(!cover.ok)throw new Error('video_cover_preview_delivery_failed');}
 if(messageId&&photo)sent=await post('editMessageMedia',{chat_id:chatId,message_id:messageId,media:payload.video_file_id?{type:'video',media:payload.video_file_id,cover:payload.graphic_url,caption:text}:{type:'photo',media:payload.graphic_url,caption:text},reply_markup:markup});
 if(!sent?.ok)sent=await post(payload.video_file_id?'sendVideo':photo?'sendPhoto':'sendMessage',payload.video_file_id?{chat_id:chatId,video:payload.video_file_id,cover:payload.graphic_url,caption:text,reply_markup:markup}:photo?{chat_id:chatId,photo:payload.graphic_url,caption:text,reply_markup:markup}:{chat_id:chatId,text,reply_markup:markup,disable_web_page_preview:true});
 if(!sent.ok)throw new Error('telegram_preview_delivery_failed');
 const storedId=sent.result.result?.message_id||messageId;
 const saved=await db.from('news_items').update({telegram_preview_message_id:storedId}).eq('id',itemId).eq('editorial_revision',revision);
 if(saved.error)throw new Error('preview_receipt_persist_failed');
 await db.from('bot_activity').insert({event_type:'preview_sent',item_id:itemId,actor:'editorial_preview',details:{revision,trace_id,preview_message_id:storedId}});
 return {revision,payload,trace_id};
}
