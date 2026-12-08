import { STORY, storyFits } from "./story-layout.mjs";

export const STORY_TYPE = Object.freeze({
  family:"Vazirmatn", headline:{size:76,weight:900}, tag:{size:31,weight:700},
  section:{size:38,weight:700}, row:{size:34,weight:500}, credit:{size:27,weight:700}, service:{size:31,weight:700},
});
export const STORY_FONT_WEIGHTS = Object.freeze(["Medium","Bold","Black"]);
const symbols={
  wallet:"M3 9h36v27H3zM39 17H28a4 4 0 0 0 0 9h11m-9-5h1M5 9l26-5 3 5",
  bag:"M8 14h26l4 24H4zm7 0V10a6 6 0 0 1 12 0v4",
  people:"M15 20a6 6 0 1 0 0-12 6 6 0 0 0 0 12zm15-2a5 5 0 1 0 0-10m-26 27v-3a11 11 0 0 1 22 0v3H4m25 0h9v-3a9 9 0 0 0-8-9",
  saving:"M8 13h26l-3 23H11zm8 0V8a5 5 0 0 1 10 0v5m-10 9h10m-5-4v8",
  calendar:"M4 10h34v27H4zm0 9h34M12 5v10M30 5v10m-18 17 4-5 5 3 8-7",
  ledger:"M10 5h24v33H10zm-4 5h8m-8 7h8m-8 7h8m-8 7h8m5-18h9m-9 7h9m-9 7h6",
  card:"M3 8h36v26H3zm0 9h36m-29 9h8",
  receipt:"M8 5h26v34l-4-3-4 3-5-3-5 3-4-3-4 3zm6 9h14m-14 7h14m-14 7h8",
  skill:"M2 14l19-8 19 8-19 8zm7 4v11l12 6 12-6V18m6-4v16",
  coin:"M21 5a16 16 0 1 1 0 32 16 16 0 0 1 0-32zm-7 12h14m-14 8h14",
  book:"M4 7h12l5 4 5-4h12v27H26l-5 4-5-4H4zM21 12v23",
  globe:"M21 4a17 17 0 1 0 0 34 17 17 0 0 0 0-34Zm-14 17h28m-14-17c8 7 8 27 0 34-8-7-8-27 0-34Z",
  trend:"M5 35h34M9 29l8-10 7 4L37 7m-12 0h12v12",
  sport:"M5 8h32v26H5zm16 0v26m-5-13a5 5 0 1 1 10 0 5 5 0 1 1-10 0",
  story:"M8 23h26m-20-9h20M14 30h20M8 14h.1M8 30h.1",
};
const iconRules=[
  [/کارت اعتباری/u,"card"],[/پس‌انداز|پس انداز/u,"saving"],[/بدهی/u,"receipt"],[/خرید/u,"bag"],
  [/مهارت|آموزش/u,"skill"],[/دیگران|گروه|اجتماع|رابطه/u,"people"],[/برنامه|زمان/u,"calendar"],
  [/دخل|هزینه/u,"ledger"],[/خرج|درآمد|بودجه/u,"wallet"],[/رشد|روند|مالی|اقتصاد/u,"trend"],[/مسابقه|ورزش|تمرین|رقابت|بازیکن/u,"sport"],
  [/کتاب|مطالعه/u,"book"],
];
const sectionColors=[
 {background:"#263b31",accent:"#f0ce84",line:"#887b54"},
 {background:"#183b38",accent:"#a7e6cb",line:"#5b8b79"},
 {background:"#273747",accent:"#b9dafe",line:"#647f9a"},
];
const safeText = s => typeof s==="string" && s.trim()===s && s.length>0 && !/[@<>\x00-\x1f]|https?:\/\//u.test(s);
const escape = s=>String(s).replace(/[&<>"']/gu,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
export function editorialStoryIcon(label) {
  return iconRules.find(([match])=>match.test(String(label??"")))?.[1]??"story";
}
export function storyIllustrationPlan({titleLines,tag,sections},evidenceRows){
  const validLines=Array.isArray(titleLines)&&titleLines.length===2&&titleLines.every(s=>safeText(s)&&s.length<=28);
  if(!validLines||!safeText(tag)||tag.length>24||!Array.isArray(sections)||sections.length<2||sections.length>3||
      !Array.isArray(evidenceRows)||evidenceRows.length<4||evidenceRows.length>9)throw Error("story_illustration_requires_review");
  const sourceIds=evidenceRows.map(r=>r.id), used=sections.flatMap(s=>Array.isArray(s.rows)?s.rows.map(r=>r.id):[]);
  if(sourceIds.some(r=>typeof r!=="string"||!r)||new Set(sourceIds).size!==sourceIds.length||
     new Set(used).size!==used.length||used.length!==sourceIds.length||!used.every(id=>sourceIds.includes(id)))throw Error("story_illustration_evidence_mismatch");
  const normalized=sections.map((s,i)=>{
    if(!safeText(s.title)||s.title.length>28||s.rows.length<2||s.rows.length>3)throw Error("story_illustration_requires_review");
    if(s.rows.some(r=>!safeText(r.label)||r.label.length>39 || (r.icon!=null&&!Object.hasOwn(symbols,r.icon))))throw Error("story_illustration_requires_review");
    if(s.icon!=null&&!Object.hasOwn(symbols,s.icon))throw Error("story_illustration_requires_review");
    return {title:s.title,icon:s.icon??editorialStoryIcon(s.title),style:sectionColors[i],rows:s.rows.map(r=>({...r,icon:r.icon??editorialStoryIcon(r.label)}))};
  });
  return {titleLines,tag,heroIcon:editorialStoryIcon(tag),sections:normalized};
}

const financialSections = [
  { title:"الگوی خرج‌کردن",icon:"wallet", rules:[
    [/بیشتر از درآمد.*خرج|خرج.*بیشتر از درآمد/u,"خرج بیشتر از درآمد","wallet"],
    [/خرید.*احساسی/u,"خرید احساسی و غیرضروری","bag"],
    [/تحت تأثیر دیگران.*خرج/u,"خرج‌کردن تحت تأثیر دیگران","people"],
  ]},
  { title:"برنامه و پس‌انداز",icon:"saving", rules:[
    [/مقدار کمی.*پس‌انداز نمی‌کنی/u,"پس‌انداز نکردن، حتی کم","saving"],
    [/برای پولت برنامه مشخصی نداری/u,"نداشتن برنامهٔ مالی","calendar"],
    [/دخل‌وخرجت رو مدیریت نمی‌کنی/u,"مدیریت نکردن دخل‌وخرج","ledger"],
  ]},
  { title:"اعتبار، بدهی و مهارت",icon:"trend", rules:[
    [/بدون فکر از کارت اعتباری استفاده می‌کنی/u,"استفادهٔ نسنجیده از کارت اعتباری","card"],
    [/بدهی‌های غیرضروری جمع می‌کنی/u,"انباشتن بدهی‌های غیرضروری","receipt"],
    [/برای افزایش درآمدت مهارت جدید یاد نمی‌گیری/u,"یاد نگرفتن مهارت برای رشد درآمد","skill"],
  ]},
];
const stricterFinanceLabels=[
  "بیشتر از درآمدت خرج می‌کنی","خریدهای احساسی و غیرضروری داری","تحت تأثیر دیگران پول خرج می‌کنی",
  "حتی مقدار کمی هم پس‌انداز نمی‌کنی","برای پولت برنامه مشخصی نداری","دخل‌وخرجت رو مدیریت نمی‌کنی",
  "بدون فکر از کارت اعتباری استفاده می‌کنی","بدهی‌های غیرضروری جمع می‌کنی","برای افزایش درآمدت مهارت جدید یاد نمی‌گیری",
];
const themeMatchers=[
  [/ورزش|فوتبال|مسابقه/u,"#192e39","#091824","sport"],
  [/اجتماع|جامعه|رابطه/u,"#16343e","#0c1d31","people"],
  [/آموزش|علم|فناوری/u,"#222f46","#10182a","book"],
  [/سیاست|سیاسی/u,"#2b2940","#10182b","globe"],
];
function balancedTitle(title){
  if(title==="عادت‌های مالی که بهتر است بازبینی کنیم")return ["عادت‌های مالی","که بهتر است بازبینی کنیم"];
  const words=String(title??"").split(/\s+/u).filter(Boolean);
  if(words.length<2)return null;
  let best=null,delta=Infinity;
  for(let i=1;i<words.length;i++){
    const a=words.slice(0,i).join(" "),b=words.slice(i).join(" ");
    if(a.length<=23&&b.length<=23&&Math.abs(a.length-b.length)<delta){best=[a,b];delta=Math.abs(a.length-b.length);}
  }
  return best;
}
export function deriveIllustratedStoryPlan(plan){
  const rows=plan?.rows;
  if(!Array.isArray(rows)||rows.length<4||rows.length>9||rows.some(r=>!safeText(r?.label)||r.value))return null;
  const titleLines=balancedTitle(plan.headline);
  if(!titleLines)return null;
  const evidence=rows.map((r,i)=>({id:String(i+1),label:r.label}));
  const knownFinancial=/مالی|پول|اقتصاد/u.test(plan.kicker) && rows.length===9 &&
    rows.every(r=>stricterFinanceLabels.includes(r.label))&&new Set(rows.map(r=>r.label)).size===9;
  let sections;
  if(knownFinancial){
    sections=financialSections.map(({title,icon,rules})=>({title,icon,rows:rules.map(([re,label,icon2])=>{
      const from=evidence.find(r=>re.test(r.label));
      return from ? {id:from.id,label,icon:icon2} : null;
    })}));
    if(sections.some(s=>s.rows.some(r=>!r)))return null;
  } else {
    if(evidence.some(r=>r.label.length>34))return null;
    const prefix=["نکات آغازین","نکات تکمیلی","ادامهٔ مرور"];
    const groupCount=Math.ceil(evidence.length/3);
    const perGroup=Math.floor(evidence.length/groupCount),extras=evidence.length%groupCount;
    let start=0;
    sections=Array.from({length:groupCount},(_,i)=>{
      const group=evidence.slice(start,start+perGroup+(i<extras?1:0));
      start+=group.length;
      const icon=group.map(r=>editorialStoryIcon(r.label)).find(name=>name!=="story");
      return {title:prefix[i],rows:group,...(icon?{icon}:{})};
    });
  }
  try{
    const out=storyIllustrationPlan({titleLines,tag:plan.kicker,sections},evidence);
    const theme=themeMatchers.find(([match])=>match.test(plan.kicker));
    if(theme){out.background=[theme[1],theme[2]];out.heroIcon=theme[3];}
    return out;
  }catch(e){if(!/^story_illustration_/u.test(e.message))throw e;return null;}
}
export function storyRowIcon(label,x,y,color){
  if(!/^#[a-f\d]{6}$/iu.test(color)||!Number.isFinite(x)||!Number.isFinite(y))throw Error("story_illustration_icon_invalid");
  return illustration(editorialStoryIcon(label),x,y,.67,color);
}
function illustration(icon,cx,cy,scale,color,sw=2.2){
  if(!Object.hasOwn(symbols,icon))throw Error("story_illustration_icon_invalid");
  return '<path data-icon="'+icon+'" d="'+symbols[icon]+'" transform="translate('+(cx-21*scale)+' '+(cy-21*scale)+') scale('+scale+')" fill="none" stroke="'+color+'" stroke-width="'+sw+'" stroke-linecap="round" stroke-linejoin="round"/>';
}
export function drawIllustratedStory(plan,logo){
  if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/u.test(logo))throw Error("story_logo_unavailable");
  const text=(s,x,y,style,color,dir="rtl")=>'<text x="'+x+'" y="'+y+'" font-family="'+STORY_TYPE.family+'" font-size="'+style.size+'" font-weight="'+style.weight+'" direction="'+dir+'" text-anchor="middle" fill="'+color+'">'+escape(s)+'</text>';
  const main={x:49,y:220,width:982,height:1450};
  if(!storyFits(main))throw Error("story_illustration_requires_review");
  const panels=plan.sections.map(({title,icon,style,rows},i)=>{
    const y=550+i*(plan.sections.length===2?414:293),h=plan.sections.length===2?363:264;
    const lineStyle=style.line,accent=style.accent;
    const picture='<circle cx="181" cy="'+(y+h/2)+'" r="87" fill="'+lineStyle+'" fill-opacity=".12" stroke="'+accent+'" stroke-opacity=".33"/>'+
      '<circle cx="181" cy="'+(y+h/2)+'" r="65" fill="'+lineStyle+'" fill-opacity=".17" stroke="'+accent+'" stroke-opacity=".51"/>'+
      illustration(icon,181,y+h/2,2.14,accent,1.55);
    const start=y+(h===264?110:133),step=h===264?56:64;
    const list=rows.map(({label,icon},j)=>{
      const baseline=start+j*step;
      return (j?'<path d="M325 '+(baseline-40)+'H944" stroke="'+lineStyle+'" stroke-opacity=".52"/>':"")+
        illustration(icon,937,baseline-12,.78,accent)+text(label,621,baseline,STORY_TYPE.row,"#fff8e6");
    }).join("");
    return '<rect x="49" y="'+y+'" width="982" height="'+h+'" rx="31" fill="'+style.background+'" stroke="'+lineStyle+'"/>'+
     '<path d="M283 '+(y+28)+'V'+(y+h-28)+'" stroke="'+lineStyle+'"/>'+picture+text(title,621,y+54,STORY_TYPE.section,accent)+list;
  }).join("");
  const softTop='<g opacity=".43" fill="none" stroke="#92bbab" stroke-width="1.5"><path d="M0 136Q224 188 536 109T1080 111M0 166Q212 212 540 139T1080 141M0 97Q225 144 533 73T1080 74"/><circle cx="225" cy="144" r="13"/><circle cx="730" cy="81" r="19"/></g>';
  const softBottom='<g opacity=".35" fill="none" stroke="#92bbab" stroke-width="1.5"><path d="M0 1828Q290 1769 571 1831T1080 1810M0 1861Q290 1802 571 1862T1080 1841"/><circle cx="621" cy="1841" r="18"/><circle cx="250" cy="1806" r="15"/></g>';
  const [startColor,endColor]=plan.background??["#1b3030","#091a22"];
  const rgb=color=>/^#[a-f\d]{6}$/iu.test(color)?color:"#1b3030";
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">'+
    '<defs><linearGradient id="story-base-v2" x2="0" y2="1"><stop stop-color="'+rgb(startColor)+'"/><stop offset="1" stop-color="'+rgb(endColor)+'"/></linearGradient></defs>'+
    '<rect width="1080" height="1920" fill="url(#story-base-v2)"/>'+softTop+softBottom+
    '<image x="779" y="215" width="252" height="164" preserveAspectRatio="xMidYMid meet" href="'+logo+'"/>'+
    '<rect x="52" y="258" width="345" height="60" rx="28" fill="#223f3b" stroke="#79a89c"/>'+text(plan.tag,224,299,STORY_TYPE.tag,"#bee9d8")+
    illustration(plan.heroIcon,540,286,1.82,"#dfc384",1.65)+
    text(plan.titleLines[0],540,410,STORY_TYPE.headline,"#fff7e6")+text(plan.titleLines[1],540,494,STORY_TYPE.headline,"#efcc86")+
    panels+
    '<path d="M165 1451H915" stroke="#8ab0a6" stroke-opacity=".59"/>'+
    text(STORY.signature,540,1525,STORY_TYPE.credit,"#efcf8b")+
    '<rect x="49" y="1570" width="982" height="89" rx="27" fill="#0c2530"/>'+
    '<g transform="translate(165 1595)"><circle cx="20" cy="20" r="19" fill="#204b5d" stroke="#99d0e7"/><path d="M9 19l23-9-5 20-7-6-4 3 2-6 10-9-14 8z" fill="#d3efff"/></g>'+
    '<g transform="translate(886 1595)"><circle cx="20" cy="20" r="19" fill="#227aa5" stroke="#a8dcec"/><path d="M7 15l6-9 7-1 3 4-6 4-2 5-7 1zm9 5 7 3-4 8-2 4-3-7zm9-8 4-4 5 7-2 6-5-3-5-1zm0 10 5 3-4 6-2-4z" fill="#bdea9b"/></g>'+
    text("@RadinNews",317,1626,STORY_TYPE.service,"#fbf2da","ltr")+'<path d="M540 1595v40" stroke="#829e90" stroke-opacity=".6"/>'+
    text("khabarradin.ir",765,1626,STORY_TYPE.service,"#fbf2da","ltr")+'</svg>';
}
