import {POSTER_REFERENCE_MEDICAL_NOTE} from './editorial-reference-credit.mjs';
import { nativePersianGate } from "./poster-persian-localization.mjs";
export const NATIVE_POSTER_VERSION = "radin-native-editorial-v7";
export const RADIN_REPRODUCTION_SIGNATURE = "تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین";
const norm = s => String(s ?? "").normalize("NFKC").replace(/\\n/g, "\n");
const digits = s => String(s).replace(/[۰-۹٠-٩]/gu, c => String("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩".indexOf(c) % 10));
const fa = s => String(s).replace(/[0-9]/gu, c => "۰۱۲۳۴۵۶۷۸۹"[Number(c)]);
const cleaned = s => norm(s).replace(/(?:https?:\/\/|www\.)\S+|@[a-z\d_.]+|\b[a-z][a-z\d_-]*\.(?:ir|com|net|org|io)\b/giu, "").replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/gu, " ").replace(/\s+/gu, " ").trim();
const key = s => cleaned(s).replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const enc = s => String(s).replace(/[&<>"']/gu, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
function rawNumberGroups(source,allowSpace=false) {
  const groups = [[]];
  for (const raw of norm(source).split(/\r?\n/u)) {
    const line=raw.trim();
    const m=line.match(/^([0-9۰-۹٠-٩]{1,2})\s*[.)،:ـ-]\s*(.+)$/u) ??
      (allowSpace?line.match(/^([0-9۰-۹٠-٩]{1,2})\s+(?![0-9۰-۹٠-٩])(.+)$/u):null);
    if (!m) continue;
    const i=Number(digits(m[1])),label=cleaned(m[2]).replace(/[.،؛:!]+$/u, "");
    if(i===1&&groups.at(-1).length)groups.push([]);
    groups.at(-1).push({i,label});
  }
  return groups;
}
const isContiguous = (g,first=1) => g.length>0&&g.every((r,i)=>r.i===first+i&&r.label.length>=2&&r.label.length<=66)&&new Set(g.map(r=>key(r.label))).size===g.length;
const listRows=g=>g.map(r=>({label:r.label,value:""}));
export function nativeNumberedList(source) {
  return listRows(rawNumberGroups(source).find(g=>g.length>=3&&g.length<=10&&isContiguous(g))??[]);
}
export function continuationNumberedList(sources) {
  if(!Array.isArray(sources)||sources.length<2)return [];
  let combined=[];
  for(const s of sources){
    const first=combined.length+1;
    const run=rawNumberGroups(s,true).find(g=>g.length<=10&&isContiguous(g,first));
    if(!run)return [];
    combined.push(...run);
  }
  if(combined.length<3||combined.length>10||!isContiguous(combined))return [];
  return listRows(combined);
}
export function normalizeNativeCaption(s) {
  const raw=norm(s).trim(); const unsigned=raw.endsWith(RADIN_REPRODUCTION_SIGNATURE) ? raw.slice(0,-RADIN_REPRODUCTION_SIGNATURE.length).trim() : raw;
  return unsigned+"\n\n"+RADIN_REPRODUCTION_SIGNATURE;
}
export function mapNumbersNeedLabels(copy,poster) {
  const relevant=copy?.slides?.[poster?.source_index-1];
  if(!relevant||poster.graphic?.rows?.length>=2)return false;
  const raw=norm(relevant.text);
  const geography=/\b(?:maps?|capitals?|capital cit(?:y|ies)|countries)\b|نقشه|پایتخت|کشورها|остров|столиц/u.test(raw.toLowerCase());
  if(!geography)return false;
  const separate=raw.split(/\r?\n/u).filter(s=>/^\s*[+−-]?[0-9۰-۹٠-٩]+(?:[.,٫][0-9۰-۹٠-٩]+)?\s*(?:°(?:\s*[CFcf])?|[%٪])?\s*$/u.test(s));
  return separate.length>=3;
}
export function prepareNativePoster(job, poster) {
  if(mapNumbersNeedLabels(job.copy,poster))throw Error("poster_map_values_need_labels");
  const evidence = job.copy?.slides ?? [];
  if (evidence.length!==job.input_snapshot?.media?.length || !evidence.length || evidence.some(s=>s.unreadable!==false)) throw Error("poster_slide_unreadable");
  const source = job.input_snapshot ?? {};
  const locale=job.copy?.persian_localization;
  const posterIndex=(job.copy?.posters??[]).indexOf(poster);
  const graphic=locale?.graphics?.[posterIndex]??poster.graphic;
  // Preserve structured numeric pairs instead of flattening them into prose or reusing an image.
  const table=graphic?.kind==="table"&&Array.isArray(graphic.rows)&&graphic.rows.length ? graphic.rows : null;
  let rows=table;
  if (!rows) {
    // All sheets are read; one canonical complete list is preferable to a fragment chosen by image index.
    const captionList=locale?.captionRows??nativeNumberedList(source.source_caption);
    const allSlideTexts=evidence.map((s,i)=>locale?.slideText?.[i]??s.text);
    const perSlide=allSlideTexts.map(nativeNumberedList);
    const continued=continuationNumberedList(allSlideTexts);
    const graphicRows=graphic?.kind==="graphic"&&Array.isArray(graphic.rows)?graphic.rows:[];
    if (evidence.length===1) rows=captionList.length?captionList:(perSlide[0].length?perSlide[0]:graphicRows);
    else if (continued.length>=3) rows=captionList.length>continued.length?captionList:continued;
    else if (perSlide.every(list=>list.length)) {
      rows=[...new Map(perSlide.flat().map(r=>[key(r.label),r])).values()];
      if (captionList.length>rows.length) rows=captionList;
    } else if (captionList.length) rows=captionList;
    else if (!perSlide.some(list=>list.length)) rows=graphicRows;
    else throw Error("poster_source_design_requires_rebuild");
  }
  const headline=cleaned(poster.headline);
  const takeaway=cleaned(poster.summary || poster.body);
  if (!headline || headline.length>115) throw Error("poster_native_copy_requires_review");
  if (!rows.length && (evidence.some(s=>norm(s.text).split(/\r?\n/u).filter(Boolean).length>=4) || key(takeaway)===key(headline) || takeaway.length<14 || takeaway.length>120)) throw Error("poster_source_design_requires_rebuild");
  if (rows.length>10) throw Error("poster_source_design_requires_rebuild");
  const plan={headline,kicker:cleaned(poster.kicker)||"گزارش رادین",rows:rows.map(r=>({label:cleaned(r.label),value:cleaned(r.value)})),unit:table?cleaned(graphic.unit):"",takeaway:rows.length?"":takeaway};
  const credit=job.copy?.reference_footer;
  if(!plan.unit&&credit?.placement==="footer"&&/^@[a-z0-9._]{1,30}$/iu.test(credit.name??""))
    plan.referenceFooter={name:credit.name,medicalNote:credit.medicalNote===POSTER_REFERENCE_MEDICAL_NOTE?POSTER_REFERENCE_MEDICAL_NOTE:""};
  nativePersianGate(plan);
  return plan;
}
const themes = [
  [/اقتصاد|مالی|پول|درآمد|مسکن/u,"#ebcc8d","#233627","#45614a","finance"],
  [/ورزش|فوتبال|تیم/u,"#c0e8ba","#192d31","#2e5b55","sport"],
  [/جامعه|اجتماع|رابطه/u,"#c1e6e1","#172e3c","#386578","society"],
  [/سیاسی|سیاست/u,"#f0cadf","#2a2439","#554262","politics"],
  [/آموزش|فناوری|علم/u,"#bedbff","#222e47","#435777","science"],
];
const itemGraphics = [
  [/کارت اعتباری/u,"M0 5h31v22H0Zm0 7h31m-24 9h8"],
  [/پس‌انداز|پس انداز/u,"M3 11h24l-3 17H6ZM9 11c0-11 12-11 12 0m-6 7v5"],
  [/بدهی/u,"M6 2h20v27l-5-3-5 3-5-3-5 3Zm5 8h10m-10 5h10m-10 5h7"],
  [/خرید/u,"M0 6h6l6 15h15l4-12H8M13 26a2 2 0 1 0 4 0 2 2 0 1 0-4 0m10 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0"],
  [/مهارت/u,"M1 7l15-6 15 6-15 7Zm5 4v9l10 5 10-5v-9m4-2v12"],
  [/دیگران/u,"M7 25c0-10 18-10 18 0m-9-13a4 4 0 1 0 0-8 4 4 0 1 0 0 8M0 22c1-5 5-7 9-7m22 7c-1-5-5-7-9-7"],
  [/برنامه/u,"M3 7h26v21H3ZM3 12h26M10 3v7m12-7v7m-12 9 4 4 8-7"],
  [/دخل|درآمد|خرج/u,"M1 28h30M4 23v-6h5v6m6 0V10h5v13m6 0V3h5v20"],
];
function layoutText(s,maxUnits,limit=3) {
  const words=fa(s).split(/\s+/u).filter(Boolean);
  if (!words.length||words.some(w=>Array.from(w).length>maxUnits)) throw Error("poster_native_copy_requires_review");
  const out=[];
  for(const w of words) {
    if(!out.length || (out.at(-1)+" "+w).length>maxUnits) out.push(w);
    else out[out.length-1]+=" "+w;
  }
  if(out.length>limit) throw Error("poster_native_copy_requires_review");
  return out;
}
export function directedMeasure(value){
  return /^[+−-]?[0-9۰-۹٠-٩]+(?:[.,٫٬][0-9۰-۹٠-٩]+)*(?:[%٪°])?$/u.test(String(value??"").trim())?"ltr":"rtl";
}
export function buildNativePosterSvg(plan, logoData) {
  const {headline,kicker,rows,unit,takeaway}=plan;
  if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/u.test(logoData)) throw Error("poster_native_logo_invalid");
  const [,accent,bg,card,theme]=themes.find(([r])=>r.test(kicker+" "+headline))??[null,"#f0d7a1","#172a3d","#324b61","default"];
  const txt=(s,x,y,px,fill="#faf5df",dir="rtl")=>'<text x="'+x+'" y="'+y+'" font-family="Vazirmatn" font-weight="900" font-size="'+px+'" text-anchor="middle" direction="'+dir+'" fill="'+fill+'">'+enc(dir==="ltr"&&String(s).startsWith("@")?s:fa(s))+'</text>';
  const lines=layoutText(headline,21,3);
  const titleY=lines.length===3?174:217;
  const shapes={
    finance:'M0 49h91M13 44v-18h12v18m18 0V15h12v29m17 0V0h12v44',
    sport:'M0 24h90M45 0v48M31 24a14 14 0 1 1 28 0 14 14 0 1 1-28 0',
    society:'M0 42l31-31 34 31 25-35M0 42h65',
    politics:'M0 43h91M8 16h74L45 0ZM15 18v23m30-23v23m31-23v23',
    science:'M1 43l20-29 19 24L61 0l28 30',
    default:'M0 7h90M0 25h63M0 43h80',
  };
  const top=381, cols=rows.length===9?3:2, h=rows.length>6&&cols===2?135:223, g=18;
  const inner=946, w=(inner-(cols-1)*g)/cols;
  const alignedEnd=rows.length ? (Math.ceil(rows.length/cols)-1)*(h+g)+top+h : top+560;
  if(alignedEnd>1150) throw Error("poster_native_copy_requires_review");
  const cards=rows.map(({label,value},i)=>{
    const col=i%cols,row=Math.floor(i/cols), groupLength=Math.min(cols,rows.length-row*cols);
    const x=67+(inner-(groupLength*w+(groupLength-1)*g))/2+(groupLength-col-1)*(w+g),y=top+row*(h+g);
    const maxLabelLines=value&&h===135?2:3;
    const l=layoutText(label,cols===3?18:26,maxLabelLines), step=value&&h===135?30:39, rowsHeight=l.length*step;
    const base=y+(value?(h===135?39:60):(h-rowsHeight)/2+46);
    const icon=(!value&&h>=200)?itemGraphics.find(([re])=>re.test(label))?.[1]:null;
    return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="24" fill="'+card+'" stroke="'+accent+'" stroke-opacity=".42"/>'+
    (value?'':'<circle cx="'+(x+w-34)+'" cy="'+(y+32)+'" r="15" fill="none" stroke="'+accent+'" stroke-opacity=".65"/>'+txt(String(i+1),x+w-34,y+39,19,accent))+
    (icon?'<path transform="translate('+(x+24)+' '+(y+22)+')" d="'+icon+'" stroke="'+accent+'" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" fill="none"/>':'')+
    l.map((line,j)=>txt(line,x+w/2,base+step*j,value&&h===135?26:cols===3?28:32)).join("")+
    (value?txt(value,x+w/2,y+h-25,30,accent,directedMeasure(value)):"");
  }).join("");
  const brief=rows.length?"":'<rect x="67" y="431" width="946" height="552" rx="40" fill="'+card+'"/>'+layoutText(takeaway,26,5).map((l,i)=>txt(l,540,601+i*73,53)).join("");
  const channelIcon='<g transform="translate(230 1282)"><circle cx="18" cy="18" r="17" fill="#204b5d" stroke="#99d0e7"/><path d="M7 17l21-8-4 18-7-5-3 3 1-6 10-8-13 7z" fill="#d3efff"/></g>';
  const earth='<g transform="translate(893 1282)"><circle cx="18" cy="18" r="17" fill="#227aa5" stroke="#a8dcec"/><path d="M6 13l6-8 7-1 2 4-6 3-2 5-6 1zm8 5 7 3-4 7-2 4-3-7zm9-8 4-4 5 7-2 6-5-3-5-1zm0 10 5 3-4 6-2-4z" fill="#bdea9b"/></g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><defs><linearGradient id="ebg" x2="0" y2="1"><stop stop-color="'+bg+'"/><stop offset="1" stop-color="#081922"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#ebg)"/>'+
  '<image x="804" y="30" width="223" height="172" preserveAspectRatio="xMidYMid meet" href="'+logoData+'"/>'+
  '<g transform="translate(87 142)" opacity=".75"><path d="'+shapes[theme]+'" stroke="'+accent+'" stroke-width="4" fill="none"/></g>'+
  '<rect x="383" y="51" width="314" height="53" rx="25" fill="'+card+'" stroke="'+accent+'"/>'+txt(kicker,540,86,28,accent)+
  lines.map((l,i)=>txt(l,540,titleY+i*64,58,i===lines.length-1?accent:"#fff6df")).join("")+
  cards+brief+(unit?txt(unit,540,alignedEnd+57,26,accent):"")+
  (plan.referenceFooter?txt("نقل محتوا از منبع",660,1184,22,accent)+txt(plan.referenceFooter.name,455,1184,22,accent,"ltr")+
    (plan.referenceFooter.medicalNote?txt(plan.referenceFooter.medicalNote,540,1216,20,accent):""):"")+
  '<path d="M67 1194H1013" stroke="'+accent+'" stroke-opacity=".62"/>'+txt(RADIN_REPRODUCTION_SIGNATURE,540,1243,28,accent)+
  '<rect x="64" y="1267" width="952" height="68" rx="25" fill="#0b2330"/>'+channelIcon+earth+
  txt("@RadinNews",363,1310,31,"#fbf2da","ltr")+'<path d="M540 1282v36" stroke="'+accent+'" stroke-opacity=".5"/>'+
  txt("khabarradin.ir",778,1310,31,"#fbf2da","ltr")+'</svg>';
}
export function nativeOutputsCanApply(job) {
  return job?.state==="applied" || (job?.state==="ready"&&Array.isArray(job.outputs)&&job.outputs.length===job.output_count&&job.outputs.length>0&&job.outputs.every(o=>o.type==="photo"&&(o.render_version===NATIVE_POSTER_VERSION || (o.render_version==="user-approved-artwork-v1"&&job.provider_receipt?.manual_artwork?.approved===true))));
}
