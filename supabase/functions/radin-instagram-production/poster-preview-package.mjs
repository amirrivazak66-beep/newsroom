// Shared private preview; publication and scheduling remain separate user actions.
const id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
export function posterPreviewPacket(job,{index=0,storyReady=false,approvedCaption}={}){
 if(!id.test(job?.id??'')||!id.test(job?.item_id??'')||!Number.isInteger(job.output_count)||job.output_count<1||job.output_count>10||!Number.isInteger(index)||index<0||index>=job.output_count)throw Error('poster_preview_invalid');
 const final=index===job.output_count-1,raw=job.copy?.caption;
 if(final&&(typeof raw!=='string'||!raw.trim()))throw Error('poster_preview_caption_missing');
 if(approvedCaption!==undefined&&(!final||typeof approvedCaption!=='string'||approvedCaption!==raw||Array.from(raw).length>1024))throw Error('approved_artwork_caption_invalid');
 const tail='\n\nکپشن کامل با انتخاب این خروجی نمایش داده می‌شود.';
 const clean=final?raw.trim():'پیش‌نمایش اسلاید '+(index+1)+' از '+job.output_count+'؛ هنوز منتشر نشده است.';
 const points=Array.from(clean);
 const caption=approvedCaption??(points.length<=1024?clean:points.slice(0,1024-Array.from(tail).length).join('').trimEnd()+tail);
 return {caption,reply_markup:{inline_keyboard:[
  ...(final?[[{text:'✅ استفاده از خروجی و نمایش گزینه‌های انتشار',callback_data:'igp:apply:'+job.id}]]:[]),
  ...(final&&storyReady?[[{text:'📥 بسته اینستاگرام',callback_data:'insta:export:'+job.item_id}]]:[]),
  [{text:'🔄 وضعیت همین درخواست',callback_data:'igp:status:'+job.id}]
 ]}};
}
export function attachPosterPreview(form,packet){
 form.set('caption',packet.caption);
 form.set('reply_markup',JSON.stringify(packet.reply_markup));
 return form;
}
export function confirmPosterPreview(result,actor,packet){
 const candidate=result?.photo?.at(-1);
 if(result?.chat?.type!=='private'||String(result.chat.id)!==String(actor)||
    typeof candidate?.file_id!=='string'||!candidate.file_id||!Number.isSafeInteger(result.message_id)||
    result.caption!==packet.caption)throw Error('poster_preview_receipt_uncertain');
 return {file_id:candidate.file_id,preview_id:result.message_id};
}
