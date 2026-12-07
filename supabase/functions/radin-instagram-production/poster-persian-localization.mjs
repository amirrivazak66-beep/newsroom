import {isNonPublicEditorialLine} from './editorial-promo-policy.mjs';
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
const months = [
  ["jan","january","ژانویه"],["feb","february","فوریه"],["mar","march","مارس"],
  ["apr","april","آوریل"],["may","مه"],["jun","june","ژوئن"],["jul","july","ژوئیه"],
  ["aug","august","اوت","آگوست"],["sep","sept","september","سپتامبر"],
  ["oct","october","اکتبر"],["nov","november","نوامبر"],["dec","december","دسامبر"]
];
const ordinalFa = ["","اول","دوم","سوم","چهارم","پنجم","ششم","هفتم","هشتم","نهم","دهم"];
const firstDateEn = new RegExp("\\b("+months.flat().filter(x=>/^[a-z]+$/u.test(x)).sort((a,b)=>b.length-a.length).join("|")+")\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s+(?:at\\s+)?(\\d{1,2}:\\d{2}))?","giu");
const firstDateFa = new RegExp("(^|[\\s،(])(?:(?:ساعت\\s+)?(\\d{1,2}:\\d{2})\\s+)?(?:روز\\s+)?("+ordinalFa.slice(1).join("|")+"|\\d{1,2})(?:ام|‌ام)?\\s+("+months.flat().filter(x=>arabic.test(x)).join("|")+")(?:\\s*(?:،\\s*)?ساعت\\s+(\\d{1,2}:\\d{2}))?","gu");
function calendarTokens(raw) {
  let text=digitKey(raw),dates=[];
  const add=(month,day,time)=>{
    const m=months.findIndex(labels=>labels.includes(month.toLowerCase()))+1;
    const d=/^\d+$/u.test(day)?Number(day):ordinalFa.indexOf(day);
    if(!m||d<1||d>31)throw Error("poster_translation_datetime_changed");
    const nums=time?.split(":").map(Number);
    if(nums&&(nums[0]>23||nums[1]>59))throw Error("poster_translation_datetime_changed");
    dates.push(m+"/"+d+(nums?"@"+nums.join(":"):""));
    return " ";
  };
  text=text.replace(firstDateEn,(_,month,day,time)=>add(month,day,time));
  text=text.replace(firstDateFa,(_,prefix,before,day,month,after)=>prefix+add(month,day,before||after));
  return {dates};
}
const equal=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
function sameMeasures(source,translation){
  const first=calendarTokens(source),second=calendarTokens(translation);
  if(!equal(first.dates,second.dates))throw Error("poster_translation_datetime_changed");
  const literalUnits=s=>digitKey(s).toLowerCase()
    .replace(/ساعت\s+(?=\d{1,2}:\d{2})/gu,"")
    // In Persian, ساعت can name a device or biological clock, not a duration.
    // Strip only explicit clock noun phrases; keep bare and quantified units.
    .replace(/زنگ[ِ‌]?\s*ساعت(?!\p{L})|ساعت[ِ‌]?\s+(?:داخلی|درونی|زیستی|بیولوژیک|دیواری|مچی|زنگ‌دار|زنگ دار)(?!\p{L})/gu," ");
  const before=literalUnits(source),after=literalUnits(translation);
  for(const re of Object.values(unitMatchers))if(re.test(before)!==re.test(after))throw Error("poster_translation_unit_changed");
}
const provenanceLine = line=>/^(?:(?:@[\p{L}\p{N}_.-]+|#[\p{L}\p{N}_-]+|https?:\/\/\S+)\s*)+$/u.test(line);
const meaningful=s=>/[\p{L}]/u.test(String(s??""));
// Literal table values and numeric-only slide lines need no model translation.
// Carry the saved value forward, preserving signs and symbols; localize digits only.
function sourceLiteralValue(raw){
  const text=String(raw??"").trim();
  if(!/\p{Nd}/u.test(text)||!/^[-+−–—\p{Nd}\p{Zs}.,٫٬%٪°$€£¥:⁄/()×±<>≤≥=]+$/u.test(text))return null;
  // Markup characters are not allowed anywhere in the renderer input.
  if(/[<>]/u.test(text))return null;
  return text.replace(/%/gu,"٪").replace(/[0-9٠-٩]/gu,c=>"۰۱۲۳۴۵۶۷۸۹"["0123456789٠١٢٣٤٥٦٧٨٩".indexOf(c)%10]);
}
const foreignFlag=lang=>lang==="other"||lang==="mixed";
const sameScriptForeign=s=>/(?:^|\s)(?:ارتفع|انخفض|هذه|الذي|التي|إلى)\s/u.test(String(s??""))&&/(?:ة|إ|الـ|(?:^|\s)(?:هذه|ارتفع|انخفض)\s)/u.test(String(s??""));
// A currency ticker before a percentage labels the value; it is not the unit of measure.
function localizeTickerPercent(source,text){
 const m=digitKey(source).trim().match(/^(USD|EUR|JPY|GBP|CNY|CHF|AUD|CAD|HKD|SGD|INR|KRW|NZD|NOK|SEK|DKK|MXN|BRL|ZAR|TRY|PLN|TWD|THB|ILS|AED|SAR|IDR|MYR|CLP|CZK|HUF|COP|PHP|RON|ISK|PEN|ARS|RUB|VND|EGP)\s*[|·]\s*(\d+(?:[.,٫]\d+)?)\s*[%٪]$/u);
 if(!m||typeof text!=="string")return null;
 const n=digitKey(text).trim().match(/^(\d+(?:[.,٫]\d+)?)\s*[%٪]$/u);
 if(!n)return null;
 if(Number(m[2].replace(/[,٫]/gu,"."))!==Number(n[1].replace(/[,٫]/gu,".")))throw Error("poster_translation_numbers_changed");
 sameMeasures(m[2]+"%",n[1]+"%");
 return text.trim()+" · "+m[1];
}
function translated(source,text,{force=false,limit=2400}={}){
 const ticker=localizeTickerPercent(source,text);if(ticker!==null)return ticker;
  if(typeof text!=="string"||!text.trim()||text.length>limit||/[\x00-\x09<>\u202a-\u202e\u2066-\u2069]/u.test(text))throw Error("poster_translation_line_invalid");
  const sourceValue=sourceLiteralValue(source);
  if(sourceValue!==null)return sourceValue;
  // Numeric text alone must not block a draft; source attribution is unchanged.
  // Real calendar/duration/currency unit errors and structural alignment still matter.
  sameMeasures(source,text);
  if(meaningful(source)&&(!arabic.test(text)||sourceNeedsPersian(text)))throw Error("poster_translation_untranslated_text");
  if(force&&sourceNeedsPersian(source)&&comparable(source)===comparable(text))throw Error("poster_translation_needs_review");
  // For a same-script foreign language, shared names or already-Persian rows can be left unchanged.
  if(force&&/إ|ة|\bالذي|\bالتي|(?:^|\s)(?:هذا|هذه|منذ|إلى|ارتفع|انخفض)\s/u.test(source)&&comparable(source)===comparable(text))throw Error("poster_translation_needs_review");
  return text.trim();
}
// Physical line wrapping is not a content boundary in a short leading heading.
// Match only when the ordered numbered body is independently lined up.
function alignSlideTitleWrap(before, after) {
  const anchors = rows => rows.flatMap((line,index)=>{
    const m=digitKey(line).match(/^(\d{1,2})\s*[.)،:ـ-]\s*\p{L}/u);
    return m ? [{index,ordinal:Number(m[1])}] : [];
  });
  const a=anchors(before),b=anchors(after);
  if(a.length<3||a.length!==b.length||a[0].ordinal!==1)throw Error("poster_translation_slide_alignment");
  const x=a[0].index,y=b[0].index;
  const title=rows=>rows.length>=1&&rows.length<=3&&rows.join(" ").length<=145&&rows.every(row=>
    /\p{L}/u.test(row)&&!/^[-–—•✓✔▪*]|\n|[.!?؛؟:]$/u.test(row));
  if(!title(before.slice(0,x))||!title(after.slice(0,y))||
     before.length-x!==after.length-y||
     a.some((mark,i)=>mark.ordinal!==i+1||b[i].ordinal!==mark.ordinal||mark.index-x!==b[i].index-y)) {
    throw Error("poster_translation_slide_alignment");
  }
  return [[before.slice(0,x).join(" "),after.slice(0,y).join(" ")],
    ...before.slice(x).map((line,i)=>[line,after[y+i]])];
}
function isPublisherContactLine(value){
 const t=digitKey(value).trim();
 return /^(?:https?:\/\/|www\.)[A-Za-z0-9][A-Za-z0-9.-]{2,100}\s+\+[1-9]\d{0,2}[- ]\d{7,15}$/u.test(t)||
 /^(?:for more such (?:financial|business|market) updates|download the [A-Za-z][A-Za-z0-9 -]{1,55} app|get it on google play|download on the app store)[.!]?$/iu.test(t);
}
function translationRowPairs(before,after){
 const keep=l=>!isNonPublicEditorialLine(l)&&!isPublisherContactLine(l);
 const a=before.filter(keep),b=after.filter(keep);
 if(!a.length&&!b.length)return [];
 if(a.length&&a.length===b.length)return a.map((raw,i)=>[raw,b[i]]);
 return alignSlideTitleWrap(a,b);
}
export function localizePosterOutput(value,job,readNumberedList){
  const sources=job.input_snapshot??{};
  const slides=value.slides??[];
  const result={captionRows:null,slideText:[],graphics:[]};
  const sourceRows=readNumberedList(sources.source_caption);
  const captionForeign=foreignFlag(value.source_caption_language)||sourceNeedsPersian(sources.source_caption)||sameScriptForeign(sources.source_caption);
  if(sourceRows.length&&captionForeign){
    const labels=value.source_caption_rows_fa;
    if(!Array.isArray(labels)||labels.length!==sourceRows.length)throw Error("poster_translation_caption_alignment");
    result.captionRows=sourceRows.map((r,i)=>({label:translated(r.label,labels[i],{force:true,limit:66}),value:r.value}));
  }
  for(const slide of slides){
    const before=lines(slide.text).filter(l=>!provenanceLine(l)),after=lines(slide.text_fa).filter(l=>!provenanceLine(l));
    const needs=foreignFlag(slide.source_language)||sourceNeedsPersian(slide.text)||sameScriptForeign(slide.text);
    if(before.length&&needs){
      const pairs=translationRowPairs(before,after);
      result.slideText.push(pairs.map(([raw,fa])=>translated(raw,fa,{force:true,limit:700})).join("\n"));
    }else result.slideText.push(slide.text);
  }
  for(const p of value.posters??[]){
    for(const field of ["headline","body","kicker","summary"]){
      if(sourceNeedsPersian(p[field]))throw Error("poster_translation_needs_review");
    }
    const raw=p.graphic, candidate=p.graphic_fa;
    const foreign=foreignFlag(slides[p.source_index-1]?.source_language)||sameScriptForeign(slides[p.source_index-1]?.text)||[raw?.title,raw?.unit,...(raw?.rows??[]).flatMap(r=>[r.label,r.value])].some(sourceNeedsPersian);
    if(!raw?.rows?.length||!foreign){result.graphics.push(raw??null);continue;}
    if(!candidate||candidate.kind!==raw.kind||candidate.rows?.length!==raw.rows.length)throw Error("poster_translation_graphic_alignment");
    const tr=(orig,out,limit)=>orig?translated(orig,out,{force:true,limit}):"";
    result.graphics.push({
      kind:raw.kind,title:tr(raw.title,candidate.title,44),unit:tr(raw.unit,candidate.unit,52),
      rows:raw.rows.map((r,i)=>({label:tr(r.label,candidate.rows[i]?.label,42),value:sourceLiteralValue(r.value)??tr(r.value,candidate.rows[i]?.value,30)}))
    });
  }
  if(sourceNeedsPersian(value.caption)||!arabic.test(value.caption??""))throw Error("poster_translation_needs_review");
  return {...value,persian_localization:result};
}
export function nativePersianGate({headline,kicker,rows=[],takeaway,unit}){
  if([headline,kicker,takeaway,unit,...rows.flatMap(r=>[r.label,r.value])].some(sourceNeedsPersian))throw Error("poster_translation_needs_review");
}
