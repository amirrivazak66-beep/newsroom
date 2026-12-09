// English device nouns are explicit context, not a license to discard a duration.
export function watchNounUnits(source,translated){
 if(!/\b(?:watches|wristwatch(?:es)?|a watch)\b/iu.test(source)||/\b(?:hr|hours?)\b/iu.test(source))return translated;
 const noun=/((?:به|در مورد|درباره(?:ٔ|‌ی)?)\s+)ساعت(?:[‌ ]?ها(?:یی|ی)?)?(?=\s+(?:نگاه|تحقیق|صحبت|فکر|خواب))|^ساعت(?:[‌ ]?ها(?:یی|ی)?)?(?=\s+(?:می[‌ ]?پوشم|را\s+دوست))/gu;
 return translated.replace(noun,(_,lead)=>lead||" ");
}
