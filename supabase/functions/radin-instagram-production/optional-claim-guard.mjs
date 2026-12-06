import {unsupportedPosterNumberKeys} from "./poster-number-evidence.mjs";

const flat=s=>String(s??"").normalize("NFKC").replace(/\s+/gu," ").trim().toLowerCase();
const sentenceKey=s=>flat(s).replace(/[.!?؟؛]+$/u,"");
const supportedExcerpt=(source,excerpt)=>{
 const e=flat(excerpt);
 return e.length>=12&&e.length<=360&&e.split(" ").length>=2&&!/https?:\/\/|@[\p{L}\p{N}_.-]+/u.test(e)&&flat(source).includes(e);
};
// Do not treat contrast, caveats, attributions, or list rows as disposable.
const qualifier=/(?:^|\s)(?:اما|ولی|با این حال|در مقابل|مگر|فقط|تنها|نه|به شرط|با وجود|با این وجود|در حالی که|از طرف دیگر|در عین حال|طبق ادعای|تأیید نشده|راستی‌آزمایی نشده|تکذیب|با این قید|موقت|برآورد)(?=\s|[,.؛؟!،]|$)/u;
const attached=/^(?:این|آن|بنابراین|در نتیجه|به همین دلیل|در نتیجهٔ آن|وی|او هم|فراتر از آن|به گفتهٔ او)\s/u;
const qualificationFollows=/^(?:اما|ولی|با این حال|در مقابل|مگر|با وجود|در حالی که|از طرف دیگر|در عین حال)\s/u;
const enumerated=/(?:^|\n)\s*(?:[0-9۰-۹٠-٩]{1,2}[.،):]|[•▪◼])\s+/u;
const sentenceParts=s=>String(s??"").split(/(?<=[.!?؟])(?=\s+|$)|\n+/u).map(x=>x.trim()).filter(Boolean);
const fieldKey=(field,index)=>field+":"+index;
export function salvageOptionalPosterClaims(value,job) {
 const input=job.input_snapshot??{};
 const source=[input.caption,input.source_caption,...(value.slides??[]).map(s=>s.text)].join("\n");
 const requested=new Map();
 for(const x of (Array.isArray(value.optional_claims)?value.optional_claims:[])){
  if(!x||!["caption","body"].includes(x.field)||!Number.isInteger(x.poster_index)||typeof x.sentence!=="string"||x.sentence.length>500)continue;
  const ix=x.field==="caption"?0:x.poster_index;
  if((x.field==="caption"&&x.poster_index!==0)||(x.field==="body"&&(ix<1||ix>(value.posters??[]).length)))continue;
  const map=requested.get(fieldKey(x.field,ix))??new Map();
  const k=sentenceKey(x.sentence);
  if(k)map.set(k,(map.get(k)??false)||supportedExcerpt(source,x.source_excerpt));
  requested.set(fieldKey(x.field,ix),map);
 }
 const omissions=[];
 const audit=(field,index,reason)=>omissions.push({field,poster_index:index,reason});
 const safeField=(field,index,text,min)=>{
  const parts=sentenceParts(text), evidence=requested.get(fieldKey(field,index));
  if(!parts.length)return text;
  const bad=parts.map(s=>{
   if(unsupportedPosterNumberKeys(source,s).length)return "number_not_supported";
   if(evidence?.get(sentenceKey(s))===false)return "evidence_not_matched";
   return null;
  });
  if(!bad.some(Boolean))return text;
  if(bad[0]||enumerated.test(text)||parts.some((s,i)=>bad[i]&&(qualifier.test(s)||attached.test(s)||attached.test(parts[i+1]??"")||qualificationFollows.test(parts[i+1]??""))))
   throw Error(bad.some(x=>x==="number_not_supported")?"poster_number_not_in_source":"poster_primary_claim_needs_review");
  const kept=parts.filter((_,i)=>!bad[i]).join(" ");
  if(kept.length<min)throw Error("poster_primary_claim_needs_review");
  for(const reason of bad)if(reason)audit(field,index,reason);
  return kept;
 };
 const posters=value.posters?.map((p,i)=>{
  if(!p||typeof p!=="object")return p;
  const highlightBad=unsupportedPosterNumberKeys(source,[p.highlight,p.highlight_label].join(" ")).length;
  if(highlightBad)audit("highlight",i+1,"number_not_supported");
  return {...p,body:safeField("body",i+1,p.body,26),...(highlightBad?{highlight:"",highlight_label:""}:{})};
 });
 return {...value,posters,caption:safeField("caption",0,value.caption,28),
   editorial_omissions:omissions};
}
