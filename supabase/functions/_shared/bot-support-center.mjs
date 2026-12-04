import {withTomanDisplay} from './toman-display.mjs';
export const SUPPORT_SECTIONS={video:'🎬 زیرنویس و ترجمه',instagram:'📥 دریافت اینستاگرام',preview:'🎨 پوستر و کاور و آماده‌سازی',media:'🏷 واترمارک و رسانه',publication:'📣 صف و انتشار',infographic:'📊 انتشار اینفوگرافیک',ai:'💳 هزینه و درخواست‌های AI',other:'⚙️ سایر خطاهای ثبت‌شده'};
const SUPPORT_GUIDES={translation_retry_requires_consent:'پاسخ ترجمه معتبر نبوده است. مدیر می‌تواند فقط یک بار ترجمه را با سرویس جایگزین و گفتار ذخیره‌شده تکرار کند؛ رونویسی مجدد انجام نمی‌شود. هزینه/رزرو نامشخص قبلی حفظ می‌شود و صفر فرض نمی‌شود.',render_checkpoint_available:'گفتار و ترجمه موجود است؛ فقط ساخت ویدیو از پیشرفت ذخیره‌شده ادامه می‌یابد. انتشار انجام نمی‌شود.',existing_provider_run_only:'فقط نتیجهٔ درخواست موجود دریافت می‌شود؛ درخواست پولی تازه به سرویس اینستاگرام ارسال نمی‌شود.',preview_ready:'پیش‌نمایش آماده است؛ بازیابی لازم نیست. صاحب خبر از وضعیت زیرنویس آن را بازبینی کند.',check_channel_receipt_no_resend:'ابتدا کانال و رسید ارسال را بررسی کنید. مرکز تعمیر، انتشار یا ارسال نامشخص را دوباره اجرا نمی‌کند.',check_usage_and_budget_no_rebill:'هزینه و رزرو همین حساب را بررسی کنید. رزرو نامشخص آزاد و درخواست AI دوباره اجرا نمی‌شود. مدیر از تنظیم بودجه سقف‌ها را بررسی کند.',use_original_design_and_budget_consent:'برای تولید دوباره از مسیر اصلی خبر، روش اقتصادی یا خلاقانه را انتخاب و هزینه را تأیید کنید. این مرکز انتخاب قبلی را بدون بررسی تکرار نمی‌کند.',check_media_receipt_no_duplicate_overlay:'رسید فایل و نتیجهٔ پردازش باید بررسی شود. واترمارک روی خروجی قبلی دوباره قرار نمی‌گیرد و کاور اقتصادی/خلاقانه واترمارک اضافه نمی‌گیرد.',publication_or_source_locked:'خبر منتشر، رد یا درگیر ارسال است. ابتدا نتیجهٔ انتشار بررسی شود؛ قفل برای تعمیر برداشته نمی‌شود.',technical_review_required:'برای این خطا تعمیر خودکار تأییدشده وجود ندارد. کد، شناسه و گزارش را برای بررسی فنی نگه دارید.',recovery_queued:'بازیابی در صف ثبت شده است؛ این پیام به معنی تکمیل خروجی نیست. از گزارش نتیجه وضعیت زنده را بررسی کنید.'};
export async function handleBotSupportCenter({db,telegram,answerCallback,update,staffIds,ownerIds}){
 telegram=withTomanDisplay(db,telegram);
 const cb=update.callback_query,m=update.message??update.edited_message,actor=String(cb?.from?.id??m?.from?.id??''),chat=cb?.message?.chat??m?.chat,data=String(cb?.data||''),text=String(m?.text||'').trim();
 if(!data.startsWith('rpr:')&&!/^\/repair(?:@\w+)?$/.test(text)&&text!=='🛠 پشتیبانی و تعمیر')return false;
 const privateStaff=staffIds.map(String).includes(actor)&&chat?.type==='private'&&String(chat.id)===actor,owner=ownerIds.map(String).includes(actor);
 const send=(text,rows=[])=>telegram('sendMessage',{chat_id:chat.id,text,reply_markup:{inline_keyboard:rows},disable_web_page_preview:true});
 if(!privateStaff){if(cb)await answerCallback(String(cb.id),'فقط مدیر و دستیار فعال در گفت‌وگوی خصوصی.');else if(chat)await send('این بخش فقط برای مدیر و دستیار فعال در گفت‌وگوی خصوصی است.');return true;}
 if(cb)await answerCallback(String(cb.id));
 const parts=data.split(':'),action=parts[1]||'home',id=parts[2],uuid=v=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v||''),home=[{text:'↩️ مرکز پشتیبانی و تعمیر',callback_data:'rpr:home'}];
 const rpc=async(a,section=null,source=null,ticket=null)=>{const r=await db.rpc('bot_support_action',{p_actor:Number(actor),p_owner:owner,p_action:a,p_section:section,p_source:source,p_ticket:ticket});if(r.error||!r.data)throw Error('support_unavailable');return r.data;};
 const errorMessages={access_denied:'دسترسی فعال نیست.',issue_unavailable:'خطا دیگر در فهرست نیست یا متعلق به دسترسی شما نیست.',ticket_unavailable:'گزارش متعلق به این حساب پیدا نشد.',manager_required:'تعمیر و تأیید هزینه فقط در اختیار مدیر است.',ticket_expired:'مهلت تأیید تمام شد؛ دوباره بررسی خطا را بزنید.',source_changed_recheck:'وضعیت خبر یا پردازش تغییر کرده است؛ دوباره بررسی کنید.',manual_review_required:'این خطا نیاز به بررسی فنی دارد؛ اجرای دوباره از این بخش مجاز نیست.'};
 const checked=r=>{if(r.error)throw Error(r.error);return r;};
 try{
 if(action==='home'){
  const rows=[[{text:'🔎 بررسی خطا',callback_data:'rpr:sections'}]];
  if(owner)rows.push([{text:'🛠 بازیابی امن',callback_data:'rpr:list:all'}],[{text:'💳 تأیید هزینه',callback_data:'rpr:history:quote'}]);
  rows.push([{text:'📋 گزارش نتیجه',callback_data:'rpr:history:report'}],[{text:'⚙️ راهنمای سایر بخش‌ها',callback_data:'rpr:config'}]);
  await send('🛠 پشتیبانی و تعمیر همهٔ بخش‌ها\n'+(owner?'مدیر می‌تواند خطاهای حساب‌ها را بررسی کند؛ بازیابی فقط پس از بررسی تازه و تأیید صریح انجام می‌شود.':'خطاها و گزارش حساب خودتان را می‌بینید؛ اقدام تعمیر با مدیر است.')+'\nارسال نامشخص، هزینهٔ نامشخص و قفل انتشار خودکار تکرار یا حذف نمی‌شوند.',rows);return true;
 }
 if(action==='config'){await send('⚙️ قالب، دسترسی، بودجه و تنظیمات\nخطاهای ثبت‌شده از «سایر خطاها» قابل بررسی‌اند.\nبودجه: /budget (مدیر)\nظاهر زیرنویس: /subtitles\nقالب اقتصادی و دسترسی دستیارها: دکمه‌های اصلی ربات؛ تنظیم مشترک با مدیر است.\nکلید سرویس یا اطلاعات محرمانه را در ربات نفرستید. تغییر کد/سرور از این مرکز خودکار انجام نمی‌شود.',[[{text:'🔎 سایر خطاها',callback_data:'rpr:list:other'}],...(owner?[[{text:'💰 تنظیم بودجه',callback_data:'botbudget:open'}]]:[]),home]);return true;}
 if(action==='sections'){await send('🔎 بررسی خطا — بخش را انتخاب کنید',[[{text:'همهٔ بخش‌ها',callback_data:'rpr:list:all'}],...Object.entries(SUPPORT_SECTIONS).map(([k,v])=>[{text:v,callback_data:'rpr:list:'+k}]),home]);return true;}
 if(action==='list'){
  if(id!=='all'&&!Object.hasOwn(SUPPORT_SECTIONS,id))throw Error('invalid_action');const r=checked(await rpc('list',id==='all'?null:id));
  await send('🔎 '+(SUPPORT_SECTIONS[id]||'همهٔ بخش‌ها')+'\nآخرین ۱۵ مورد؛ برای بررسی و تهیهٔ گزارش، مورد را انتخاب کنید.'+(!r.rows.length?'\nمورد متوقف‌شده یا آمادهٔ بازبینی ثبت نشده است.':''),[...r.rows.map((v,i)=>[{text:(i+1)+' — '+SUPPORT_SECTIONS[v.section]+' | '+String(v.error_code||v.state).slice(0,45),callback_data:'rpr:check:'+v.section+':'+v.source_id}]),home]);return true;
 }
 if(action==='check'){
  if(!Object.hasOwn(SUPPORT_SECTIONS,id)||!uuid(parts[3]))throw Error('invalid_action');const r=checked(await rpc('check',id,parts[3]));
  const rows=[];if(owner&&['render','poll','translate'].includes(r.operation))rows.push([{text:'🛠 بازیابی امن — بررسی هزینه',callback_data:'rpr:quote:'+r.ticket}]);
  rows.push([{text:'📋 گزارش نتیجه',callback_data:'rpr:report:'+r.ticket}],home);
  await send('🔎 بررسی خطا\nبخش: '+SUPPORT_SECTIONS[r.section]+'\nحساب: '+r.target_actor+'\nشناسه: '+r.source_id+'\nوضعیت: '+r.state+'\nکد: '+(r.error_code||'بدون کد')+'\n\n'+(SUPPORT_GUIDES[r.result_code]||SUPPORT_GUIDES.technical_review_required)+'\n\nکد گزارش: '+r.ticket,rows);return true;
 }
 if(action==='history'){
  const r=checked(await rpc('history'));await send((id==='quote'?'💳 تأیید هزینه':'📋 گزارش نتیجه')+'\nگزارش‌های تهیه‌شده با همین حساب'+(!r.rows.length?'\nابتدا از بررسی خطا یک مورد انتخاب کنید.':''),[...r.rows.map((v,i)=>[{text:(i+1)+' — '+SUPPORT_SECTIONS[v.section]+' | '+v.state,callback_data:'rpr:'+(id==='quote'?'quote':'report')+':'+v.id}]),home]);return true;
 }
 if(!['quote','run','report'].includes(action)||!uuid(id))throw Error('invalid_action');
 if(action!=='report'&&!owner)throw Error('manager_required');
 const r=checked(await rpc(action==='run'?'recover':action,null,null,id));
 if(action==='quote'){
  await send('💳 تأیید هزینه\n'+(SUPPORT_GUIDES[r.result_code]||SUPPORT_GUIDES.technical_review_required)+'\n\n'+(r.can_recover?(r.operation==='translate'?'سقف هزینهٔ جدید ترجمه: $0.011؛ این مبلغ افزون بر مصرف قبلی است و از بودجهٔ صاحب خبر کسر می‌شود. رزرو نامشخص قبلی آزاد نمی‌شود. سقف بودجه و اعتبار هنگام اجرا دوباره بررسی می‌شود. این تأیید یک‌بارمصرف و تا ۱۵ دقیقه معتبر است؛ انتشار انجام نمی‌شود.':'مصرف جدید OpenAI برای این بازیابی: $0؛ از گفتار/ترجمه یا درخواست دریافت موجود استفاده می‌شود. سهمیهٔ پردازش/انتقال سرویس ممکن است مصرف شود؛ مبلغ آن در این مرکز قابل قیمت‌گذاری نیست.\nاین تأیید فقط برای همین درخواست و حداکثر ۱۵ دقیقه معتبر است. انتشار انجام نمی‌شود.'):'بازیابی مستقیم در دسترس نیست یا تأیید منقضی/مصرف شده است؛ دوباره بررسی کنید.'),[...(r.can_recover?[[{text:'✅ تأیید و ثبت بازیابی',callback_data:'rpr:run:'+id}]]:[]),[{text:'📋 گزارش نتیجه',callback_data:'rpr:report:'+id}],home]);return true;
 }
 if(action==='run'){await send('🛠 بازیابی امن\n'+(r.already_processed?'این تأیید قبلاً مصرف شده؛ کار دوباره ثبت نشد.':SUPPORT_GUIDES.recovery_queued),[[{text:'📋 گزارش نتیجه',callback_data:'rpr:report:'+id}],home]);return true;}
 await send('📋 گزارش نتیجه\nبخش: '+SUPPORT_SECTIONS[r.section]+'\nکد گزارش: '+r.ticket+'\nوضعیت اقدام: '+r.state+'\nوضعیت فعلی کار: '+r.current_state+'\n'+(SUPPORT_GUIDES[r.result_code]||SUPPORT_GUIDES.technical_review_required)+'\n\nفقط review/complete یا رسید ثبت‌شده نشان‌دهندهٔ تکمیل مرحله است؛ ثبت در صف، موفقیت نهایی نیست.',[[{text:'🔄 بررسی نتیجهٔ تازه',callback_data:'rpr:report:'+id}],home]);return true;
 }catch(e){await send(errorMessages[e.message]||'دریافت یا ثبت پشتیبانی انجام نشد؛ تغییری را موفق فرض نکنید. دوباره بررسی کنید.',[home]);return true;}
}
