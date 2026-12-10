export type EditorialPayload = { title: string; body: string; category: string; source_name: string; source_type: string; pub_date: string | null; graphic_url: string; original_image_url: string; video_file_id: string | null; instagram_mode?: string; instagram_media?: any[] };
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
