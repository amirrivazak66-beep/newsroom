import {wmBoundedBytes} from './media-watermark.mjs';
import {mp4TrackKinds} from './mp4-tracks.mjs';
export async function videoPersianSource({db,job,telegram,fetcher=fetch,env=k=>Deno.env.get(k)}){
 const direct=job.source_kind==='telegram',expected=direct?'tg/'+job.actor_id+'/'+job.id+'/source.mp4':null;
 if(direct?job.source_path!==expected:!job.source_path.startsWith('ig/'+job.actor_id+'/'))throw Error('video_source_invalid');
 const bucket=db.storage.from('instagram-imports'),cached=await bucket.download(job.source_path);
 if(cached.data){if(cached.data.size>20*1024*1024)throw Error('video_source_unavailable');return new Uint8Array(await cached.data.arrayBuffer());}
 if(!direct||job.state!=='transcribing')throw Error('video_source_unavailable');
 const token=env('BOT_TOKEN');if(!token||!job.source_file_id)throw Error('video_source_unavailable');
 const info=await telegram('getFile',{file_id:job.source_file_id}),file=info.result?.result,path=String(file?.file_path||'');
 if(!info.response?.ok||!info.result?.ok||!file||!/^[-a-zA-Z0-9_]+\/[-a-zA-Z0-9_.]+$/.test(path)||path.includes('..')||!Number.isFinite(file.file_size)||file.file_size>20*1024*1024)throw Error('telegram_video_download_unavailable');
 const bytes=await wmBoundedBytes(await fetcher('https://api.telegram.org/file/bot'+token+'/'+path,{redirect:'error',signal:AbortSignal.timeout(30000)}),20*1024*1024);
 if(!mp4TrackKinds(bytes).video)throw Error('telegram_video_mp4_required');
 const saved=await bucket.upload(expected,bytes,{contentType:'video/mp4',upsert:false});if(saved.error)throw Error('video_source_receipt_uncertain');return bytes;
}
export function telegramSubtitleOffer(itemId){return {text:'🎬 ویدیوی تلگرام ذخیره شد؛ آیا ترجمه و زیرنویس فارسی روی خود ویدیو می‌خواهید؟\nزیرنویس تا ۱۸۰ ثانیه؛ گفتار فارسی برای مدیر و حساب‌های مجازشده توسط مدیر قابل پردازش است. ویدیوهای بیشتر از ۹۰ ثانیه، روزانه مجموعاً ۳ مورد برای مدیر و دستیارها سهمیهٔ مشترک دارند. فرمت فایل MP4 و حجم آن حداکثر ۲۰ مگابایت است. پیش از شروع، سقف هزینه به تومان برای تأیید نمایش داده می‌شود. بدون تأیید، زیرنویس ساخته نمی‌شود.',reply_markup:{inline_keyboard:[[{text:'🎬 ترجمه و زیرنویس فارسی ویدیو',callback_data:'ig:fa:start:'+itemId}],[{text:'📝 فقط ترجمهٔ کپشن انگلیسی',callback_data:'processnews:'+itemId+':en'}],[{text:'📝 فقط ترجمهٔ کپشن عربی',callback_data:'processnews:'+itemId+':ar'}],[{text:'بدون زیرنویس و ترجمه، ادامه',callback_data:'processnews:'+itemId+':none'}]]}};}
