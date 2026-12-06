const arabic = /[\p{Script=Arabic}&&[\p{L}]]/v;
const digitKey = s=>String(s??"").normalize("NFKC").replace(/[۰-۹٠-٩]/gu,c=>String("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩".indexOf(c)%10));
const lines = s=>String(s??"").replace(/\\n/gu,"\n").split(/\r?\n/u).map(x=>x.trim()).filter(Boolean);
const comparable = s=>String(s??"").normalize("NFKC").replace(/[\p{M}\p{P}\s\u200c\u200d]/gu,"").toLowerCase();
const unitMatchers = {
  percent:/[%٪]|\bpercent(?:age)?\b|درصد/u,
  dollar:/\$|\b(?:usd|dollars?)\b|دلار/u,
  euro:/€|\b(?:eur|euros?)\b|یورو/u,
  km:/(?<![a-z])(?:km|kilomet(?:re|er)s?)(?![a-z])|کیلومتر/u,
  kg:/(?<![a-z])(?:kg|kilograms?)(?![a-z])|کیلوگرم/u,
  tonne:/\b(?:tonnes?|metric tons?)\b|تن متریک/u,
  mile:/(?<![a-z])(?:mi|miles?)(?![a-z])|مایل/u,
  minute:/(?<![a-z])(?:min|minutes?)(?![a-z])|دقیقه/u,
  hour:/(?<![a-z])(?:hr|hours?)(?![a-z])|ساعت/u,
  celsius:/°\s*c\b|\bcelsius\b|سانتی‌گراد|سانتیگراد|سلسیوس/u,
  fahrenheit:/°\s*f\b|\bfahrenheit\b|فارنهایت/u,
};
export function sourceNeedsPersian(s){
  const text=String(s??"").replace(/https?:\/\/\S+|@[\p{L}\p{N}_.-]+/gu,"");
  const chars=Array.from(text).filter(c=>/\p{L}/u.test(c)),fa=chars.filter(c=>arabic.test(c)).length;
  return !!chars.length&&(fa===0||(chars.length-fa>=8&&fa*2<chars.length));
}
const numberTokens=s=>(digitKey(s).replace(/[−﹣]/gu,"-").replace(/(?<=\d)\s*[-–—]\s*(?=\d)/gu,"~").match(/[+-]?\d+(?:(?:[.,٫٬])\d+)*/gu)??[])
  .map(x=>x.replace(/٬/gu,"").replace(/,(?=\d{3}(?:\D|$))/gu,"").replace(/٫/gu,".").replace(/,/gu,"."));
function sameMeasures(source,translation){
  const first=numberTokens(source),second=numberTokens(translation);
  if(first.length!==second.length||first.some((n,i)=>n!==second[i]))throw Error("poster_translation_numbers_changed");
  const before=String(source).toLowerCase(),after=String(translation).toLowerCase();
  for(const re of Object.values(unitMatchers))if(re.test(before)!==re.test(after))throw Error("poster_translation_unit_changed");
}
const meaningful=s=>/[\p{L}]/u.test(String(s??""));
const foreignFlag=lang=>lang==="other"||lang==="mixed";
const sameScriptForeign=s=>/(?:^|\s)(?:ارتفع|انخفض|هذه|الذي|التي|إلى)\s/u.test(String(s??""))&&/(?:ة|إ|الـ|(?:^|\s)(?:هذه|ارتفع|انخفض)\s)/u.test(String(s??""));
function translated(source,text,{force=false,limit=2400}={}){
  if(typeof text!=="string"||!text.trim()||text.length>limit||/[\x00-\x09<>\u202a-\u202e\u2066-\u2069]/u.test(text))throw Error("poster_translation_needs_review");
  sameMeasures(source,text);
  if(meaningful(source)&&(!arabic.test(text)||sourceNeedsPersian(text)))throw Error("poster_translation_needs_review");
  if(force&&sourceNeedsPersian(source)&&comparable(source)===comparable(text))throw Error("poster_translation_needs_review");
  // For a same-script foreign language, shared names or already-Persian rows can be left unchanged.
  if(force&&/إ|ة|\bالذي|\bالتي|(?:^|\s)(?:هذا|هذه|منذ|إلى|ارتفع|انخفض)\s/u.test(source)&&comparable(source)===comparable(text))throw Error("poster_translation_needs_review");
  return text.trim();
}
export function localizePosterOutput(value,job,readNumberedList){
  const sources=job.input_snapshot??{};
  const slides=value.slides??[];
  const result={captionRows:null,slideText:[],graphics:[]};
  const sourceRows=readNumberedList(sources.source_caption);
  const captionForeign=foreignFlag(value.source_caption_language)||sourceNeedsPersian(sources.source_caption)||sameScriptForeign(sources.source_caption);
  if(sourceRows.length&&captionForeign){
    const labels=value.source_caption_rows_fa;
    if(!Array.isArray(labels)||labels.length!==sourceRows.length)throw Error("poster_translation_needs_review");
    result.captionRows=sourceRows.map((r,i)=>({label:translated(r.label,labels[i],{force:true,limit:66}),value:r.value}));
  }
  for(const slide of slides){
    const before=lines(slide.text),after=lines(slide.text_fa);
    const needs=foreignFlag(slide.source_language)||sourceNeedsPersian(slide.text)||sameScriptForeign(slide.text);
    if(before.length&&needs){
      if(before.length!==after.length)throw Error("poster_translation_needs_review");
      result.slideText.push(before.map((raw,i)=>translated(raw,after[i],{force:true,limit:700})).join("\n"));
    }else result.slideText.push(slide.text);
  }
  for(const p of value.posters??[]){
    for(const field of ["headline","body","kicker","summary"]){
      if(sourceNeedsPersian(p[field]))throw Error("poster_translation_needs_review");
    }
    const raw=p.graphic, candidate=p.graphic_fa;
    const foreign=foreignFlag(slides[p.source_index-1]?.source_language)||sameScriptForeign(slides[p.source_index-1]?.text)||[raw?.title,raw?.unit,...(raw?.rows??[]).flatMap(r=>[r.label,r.value])].some(sourceNeedsPersian);
    if(!raw?.rows?.length||!foreign){result.graphics.push(raw??null);continue;}
    if(!candidate||candidate.kind!==raw.kind||candidate.rows?.length!==raw.rows.length)throw Error("poster_translation_needs_review");
    const tr=(orig,out,limit)=>orig?translated(orig,out,{force:true,limit}):"";
    result.graphics.push({
      kind:raw.kind,title:tr(raw.title,candidate.title,44),unit:tr(raw.unit,candidate.unit,52),
      rows:raw.rows.map((r,i)=>({label:tr(r.label,candidate.rows[i]?.label,42),value:tr(r.value,candidate.rows[i]?.value,30)}))
    });
  }
  if(sourceNeedsPersian(value.caption)||!arabic.test(value.caption??""))throw Error("poster_translation_needs_review");
  return {...value,persian_localization:result};
}
export function nativePersianGate({headline,kicker,rows=[],takeaway,unit}){
  if([headline,kicker,takeaway,unit,...rows.flatMap(r=>[r.label,r.value])].some(sourceNeedsPersian))throw Error("poster_translation_needs_review");
}
