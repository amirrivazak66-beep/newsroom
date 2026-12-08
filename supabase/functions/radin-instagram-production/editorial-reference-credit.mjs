import {chooseApprovedReference} from "./reference-learning.mjs";
// Content stays in the heading, provenance stays in the footer.
const POSTER_PROCESS_LABEL=/^(?:ترجمه(?:[ٔ‌]|\s)* (?:پست|رفرنس|محتوای ارسالی)|متن هر بند از منبع|نقل(?:[‌\s]+)(?:قول|محتوا)(?:[‌\s]+)از|توصیه(?:[ٔ‌]|\s)* پزشکی تحریریه)(?:\s|[،؛:|]|$)/u;
export const POSTER_REFERENCE_MEDICAL_NOTE="این مطلب توصیهٔ پزشکی تحریریه نیست";
export function assertEditorialHeading(p,snapshot){
  const handles=String(snapshot?.source_name??"").trim().toLowerCase();
  for(const key of ["headline","headline_top","headline_bottom","kicker"]){
    const text=String(p?.[key]??"").normalize("NFKC").trim();
    if(POSTER_PROCESS_LABEL.test(text)||(/^@[a-z0-9._]{1,30}$/iu.test(handles)&&text.toLowerCase().includes(handles)))
      throw Error("poster_reference_title_needs_review");
  }
}
function referenceOrdinalListCount(slides){
  const read=line=>Number(String(line??"").normalize("NFKC").replace(/[۰-۹٠-٩]/gu,c=>String("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩".indexOf(c)%10)).trim().match(/^(\d{1,2})\s*[.)،:ـ-]\s*\p{L}/u)?.[1])||null;
  const lines=slides.map(s=>String(s?.text??"").replace(/\\n/gu,"\n").split(/\r?\n/u).filter(x=>x.trim()));
  const follows=nums=>nums.length>=4&&nums.length<=10&&nums.every((n,i)=>n===i+1);
  const leads=lines.map(group=>read(group[0]));
  const core=leads.slice(leads[0]===null?1:0,leads.at(-1)===null?-1:undefined);
  if(follows(core))return core.length;
  return Math.max(0,...lines.map(group=>group.map(read).filter(n=>n!==null)).filter(follows).map(nums=>nums.length));
}
export function referenceEditorialRecipe(job,copy,{profile="telegram",choose=chooseApprovedReference}={}){
  const slides=copy?.slides;
  if(!Array.isArray(slides)||!slides.length||slides.some(q=>["table","chart","map","timeline"].includes(q?.visual_kind)))return null;
  const amount=referenceOrdinalListCount(slides);
  if(amount<4||amount>10)return null;
  const t=choose({family:"diagram",profile,encoding:"grouped-list",layout:"matrix",density:amount>=8?"dense":"medium"});
  if(t?.recipeKey!=="editorial-attributed-illustrated-list")return null;
  return {version:"reference-editorial-v1",recipe:t.recipeKey,approvedExample:t.approvedExample,provenancePlacement:"footer",keepSourceOrder:true,keepMeasurements:true};
}
export function verifiedPosterCredit(copy,snapshot,usernames){
  const saved=String(snapshot?.source_name??"").trim();
  const names=[...new Set((usernames??[]).filter(s=>typeof s==="string"&&/^[a-z0-9._]{1,30}$/iu.test(s)).map(s=>s.toLowerCase()))];
  if(names.length!==1||!/^@[a-z0-9._]{1,30}$/iu.test(saved)||saved.toLowerCase()!=="@"+names[0])return null;
  const subjects=(copy?.posters??[]).flatMap(p=>[p.headline,p.kicker,p.body]).join(" ");
  const medical=/توصیه.{0,12}پزشکی|توصیه.{0,12}درمانی|ناشتا|فشار\s*خون|سلامت\s*مغز|بهبود\s*حافظه|درمان|بیش[‌\s]*فعالی/u.test(subjects);
  return {name:"@"+names[0],placement:"footer",medicalNote:medical?POSTER_REFERENCE_MEDICAL_NOTE:""};
}
export async function enrichPosterEditorialCopy(db,job,copy){
  const learned=referenceEditorialRecipe(job,copy);
  let credit;
  if(/^@[a-z0-9._]{1,30}$/iu.test(String(job.input_snapshot?.source_name??"").trim())){
    try{
      const data=await db.from("instagram_import_jobs").select("username:post->>username")
        .eq("item_id",job.item_id).eq("actor_id",job.actor_id).eq("state","complete").limit(3);
      if(!data.error)credit=verifiedPosterCredit(copy,job.input_snapshot,(data.data??[]).map(r=>r.username));
    }catch{}
  }
  return {...copy,...(learned?{reference_editorial_recipe:learned}:{}),...(credit?{reference_footer:credit}:{})};
}
