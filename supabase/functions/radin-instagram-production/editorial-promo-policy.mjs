// Remove standalone calls to action and sales copy, not attribution or editorial brand mentions.
export function isEditorialPromoLine(raw){
 const s=String(raw??"").normalize("NFKC").replace(/[\u200c\u200d]/gu," ").replace(/^[\s•✓✔▪*]+|[.!؟!…،؛\s]+$/gu,"").replace(/\s+/gu," ").trim();
 if(!s||s.length>160)return false;
 return /^[\p{L}\p{N}_. -]{1,48}\s*\|\s*@[\p{L}\p{N}_.-]{1,32}\s*\|\s*(?:Instagram\s+)?follow us for more$/iu.test(s)||
 /^(?:please\s+)?(?:save (?:this|the) post(?: for later)?|like (?:this|the) post|drop a like|follow (?:us|this page|@[\p{L}\p{N}_.-]{1,32})(?: for more(?: updates| tips)?)?|share (?:this|the) post|like,\s*save(?:\s*(?:and|&)\s*share)?|shop now|buy now|link in (?:our\s+)?bio|subscribe for more)$/iu.test(s)||
 /^(?:لطفا[ً]?\s+)?(?:(?:این|همین|آن)\s+(?:پست|مطلب|ویدیو|ویدئو)\s+را\s+(?:لایک|ذخیره|سیو|بازنشر|هم رسانی|به اشتراک)\s*(?:کنید|کن)|(?:لایک|سیو|ذخیره|بازنشر)\s*(?:کنید|کن)|(?:برای (?:مطالب|محتوای) بیشتر )?(?:ما|پیج ما|این پیج|این صفحه|@[\p{L}\p{N}_.-]{1,32}) را دنبال کنید|همین حالا خرید کنید|لینک (?:خرید )?(?:در )?بیو(?:گرافی)?(?: است)?)$/u.test(s);
}
export function isNonPublicEditorialLine(raw){
 const s=String(raw??"").normalize("NFKC").trim();
 return isEditorialPromoLine(s)||
 /^(?:منبع(?: مطلب| تصویر| خبر)?|نام منبع|source(?: credit)?|credits?)\s*[:：]\s*\S.{0,220}$/iu.test(s)||
 /^(?:نقل(?: محتوا)? از منبع|برگرفته از منبع)(?:\s+[^.!؟\n]{1,125})?\s*(?:است)?[.!؟]?\s*$/u.test(s)||
 /^(?:(?:نقل از منبع[؛؛،]\s*)?(?:مستقلا[ً]?\s+)?(?:این منبع |صحت (?:این مطلب|منبع) )?(?:تأیید|تایید|تکذیب|راستی آزمایی|راستی‌آزمایی) (?:نشده(?: است)?|شده(?: است)?)|تحریریه (?:این )?منبع را (?:تأیید|تایید|تکذیب) نمی[‌ ]کند)[.!؟]?\s*$/u.test(s);
}
export function stripEditorialPromo(value){
 if(typeof value!=="string")return value;
 return value.split(/\r?\n/u).map(row=>{
   if(isNonPublicEditorialLine(row))return "";
   const parts=row.split(/(?<=[.!؟؛])\s+/u),kept=parts.filter(part=>!isNonPublicEditorialLine(part));
   return kept.length===parts.length?row:kept.join(" ");
 }).join("\n").replace(/\n{3,}/gu,"\n\n").trim();
}
export function withoutPromoCopy(value){
 const pick=p=>{
   if(!p||typeof p!=="object")return p;
   const o={...p};
   for(const k of ["headline","body","summary","kicker"])if(typeof o[k]==="string")o[k]=stripEditorialPromo(o[k]);
   return o;
 };
 return {...value,caption:stripEditorialPromo(value.caption),...(Array.isArray(value.posters)?{posters:value.posters.map(pick)}:{})};
}
