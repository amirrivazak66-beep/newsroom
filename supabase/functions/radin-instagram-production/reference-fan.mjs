import {materialForFan} from './reference-material.mjs';
// A fan chart requires independent visual review. OCR percentages alone do not prove shape.
export const FAN_REFERENCE_VERSION="radin-reference-fan-v1";
const fanDigits=s=>String(s??"").normalize("NFKC").replace(/[۰-۹٠-٩]/gu,c=>String("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩".indexOf(c)%10));
const fanFa=s=>String(s).replace(/[0-9]/gu,c=>"۰۱۲۳۴۵۶۷۸۹"[Number(c)]).replace(/\./gu,"٫");
const fanLines=s=>String(s??"").replace(/\\n/gu,"\n").split(/\r?\n/u).map(x=>x.trim()).filter(Boolean);
const fanHtml=s=>String(s??"").replace(/[&<>"']/gu,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
const fanSwatches=["#730d20","#95122b","#ac1733","#c6203d","#da2942","#ec3d50","#b11d3c","#ed5566","#bd3851","#ef6d7b","#9a3148"];
function fanPercentRow(line){
 const raw=fanDigits(line).replace(/٫/gu,".");
 const m=raw.match(/^(.{1,65}?)\s+([0-9]{1,3}(?:\.[0-9]{1,2})?)\s*[%٪](?:\s+([0-9]{1,4})\s+[\p{L}\s]{1,30})?$/u);
 if(!m||!/\p{L}/u.test(m[1]))return null;
 const n=Number(m[2]), count=m[3]===undefined?null:Number(m[3]);
 if(!Number.isFinite(n)||n<=0||n>100||count===0)return null;
 return {label:line.slice(0,m[1].length).trim(),exact:m[2],amount:n,count};
}
export function reviewedFanPlan(job){
 const ref=job?.copy?.reference_visual;
 if(ref?.family!=="chart"||ref.encoding!=="segmented-fan")return null;
 const slides=job.copy.slides, media=job.input_snapshot?.media;
 if(ref.reviewed!==true||ref.coverage!=="complete"||ref.palette!=="red"||ref.sourceRevision!==job.source_revision||
   !Number.isInteger(ref.sourceIndex)||job.output_count!==1||job.copy.posters?.length!==1||
   !/^@[a-z0-9._]{1,30}$/iu.test(ref.sourceCredit??"")||
   ref.sourceCredit!==job.input_snapshot?.source_name||!Array.isArray(slides)||!Array.isArray(media)||
   slides.length!==media.length||slides.length<1||slides.length>10)
   throw Error("reference_fan_needs_review");
 const at=ref.sourceIndex-1, slide=slides[at];
 if(!slide||slide.index!==ref.sourceIndex||slide.unreadable!==false||ref.mediaKey!==media[at]?.storage_path||!ref.mediaKey||
    ref.sourceIndex!==job.copy.posters[0].source_index)throw Error("reference_fan_needs_review");
 // For albums use this route only if the chart is the entire selection. No silent loss of other slide rows.
 if(slides.length!==1)throw Error("reference_fan_album_coverage");
 const source=fanLines(slide.text).map(fanPercentRow).filter(Boolean);
 const tr=fanLines(job.copy.persian_localization?.slideText?.[at]??slide.text_fa??slide.text).map(fanPercentRow).filter(Boolean);
 if(source.length<3||source.length>11||source.length!==tr.length||
   source.length!==ref.expectedRows||
   Math.abs(source.reduce((a,b)=>a+b.amount,0)-100)>0.15||
   new Set(source.map(r=>r.label.toLocaleLowerCase())).size!==source.length||
   new Set(tr.map(r=>r.label)).size!==tr.length||
   tr.some((r,i)=>r.amount!==source[i].amount||r.count!==source[i].count||!/[\p{Script=Arabic}]/u.test(r.label)))
   throw Error("reference_fan_evidence_incomplete");
 const rows=source.map((r,i)=>({...r,label:tr[i].label,tint:fanSwatches[i%fanSwatches.length]}));
 if(rows.some(r=>Array.from(r.label).length>34))throw Error("reference_fan_label_overflow");
 const title=String(ref.title??job.copy.posters[0].headline),period=String(ref.period??""),filing=String(ref.filing??"");
 if(!title||title.length>42||period.length>65||filing.length>65)throw Error("reference_fan_label_overflow");
 return {title,period,filing,sourceCredit:ref.sourceCredit,rows};
}
export function renderReferenceFan(job,logoData,{profile="telegram",portrait,portraitName,portraitCredit,contextNote,material}={}){
 const plan=reviewedFanPlan(job);
 if(!plan)return null;
 if(!["telegram","story"].includes(profile)||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/u.test(logoData??""))throw Error("reference_fan_renderer_unavailable");
 const surface=material?materialForFan(material,{sourceSha256:job.copy.reference_visual.mediaSha256,count:plan.rows.length}):null;
 if(job.copy.reference_visual.reviewedTextureRequired===true&&!surface?.grainStep)throw Error("reference_texture_unconfirmed");
 if(surface)plan.rows.forEach((row,i)=>row.tint=surface.sectorColors[i]);
 const inkFor=c=>{const a=c.slice(1).match(/[a-f0-9]{2}/giu).map(v=>parseInt(v,16));return a[0]*.2126+a[1]*.7152+a[2]*.0722>154?"#311827":"#ffffff";};
 const story=profile==="story",h=story?1920:1350,head=story?200:92,cy=story?1060:830,cx=116,r=story?550:540;
 const total=plan.rows.reduce((a,b)=>a+b.amount,0), first=-91, sweep=109;
 const pos=(radius,a)=>[+(cx+radius*Math.cos(a*Math.PI/180)).toFixed(2),+(cy+radius*Math.sin(a*Math.PI/180)).toFixed(2)];
 let angle=first;
 const sectors=plan.rows.map((row,i)=>{
  const end=angle+sweep*row.amount/total;
  const [x,y]=pos(r,angle),[x2,y2]=pos(r,end),[nx,ny]=pos(r*0.81,(angle+end)/2);
  angle=end;
  return `<path data-slice="${i+1}" d="M${cx},${cy} L${x},${y} A${r},${r} 0 0 1 ${x2},${y2} Z" fill="${row.tint}" stroke="#fdf7ee" stroke-width="2.8"/>`+(row.amount>=4?`<text x="${nx}" y="${ny}" dy="7" text-anchor="middle" fill="${inkFor(row.tint)}" font-size="24" direction="ltr">${fanFa(row.exact)}٪</text>`:"");
 }).join("");
 const rowTop=story?389:277, gap=Math.min(story?72:62,Math.floor((story?1005:842)/plan.rows.length)), linen=plan.rows.map((row,i)=>{
  const y=rowTop+gap*i,x=1010;
  const name=row.count===null?row.label:`${row.label} · ${fanFa(row.count)} دارایی`;
  return `<g data-company="${i+1}"><rect x="${x-323}" y="${y-32}" width="338" height="45" rx="14" fill="#fff6ea"/><circle cx="${x-2}" cy="${y-10}" r="8" fill="${row.tint}"/><text x="${x-20}" y="${y-7}" text-anchor="end" direction="rtl" font-size="${plan.rows.length>12?21:23}" fill="#14253d">${fanHtml(name)}</text><text x="${x-311}" y="${y-7}" direction="ltr" font-size="22" fill="#6a1628">${fanFa(row.exact)}٪</text></g>`;
 }).join("");
 const footer=story?1618:1120;
 const px=87,py=footer-(story?500:380),pw=story?334:284,ph=story?397:333;
 if(portrait&&(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/u.test(portrait)||typeof portraitName!=="string"||!portraitName.trim()))throw Error("reference_subject_asset_invalid");
 const storyNote=story&&contextNote?.title&&contextNote?.detail?`<rect x="435" y="1263" width="568" height="141" rx="26" fill="#efe2d3"/><text x="965" y="1320" text-anchor="end" direction="rtl" font-size="33" fill="#14253d">${fanHtml(contextNote.title)}</text><text x="965" y="1369" text-anchor="end" direction="rtl" font-size="25" fill="#455970">${fanHtml(contextNote.detail)}</text>`:"";
 const visualSubject=portrait?`<defs><clipPath id="subject-portrait"><rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="30"/></clipPath></defs><rect x="${px-5}" y="${py-5}" width="${pw+10}" height="${ph+10}" rx="34" fill="#d9b670"/><image data-editorial-subject="verified" href="${portrait}" x="${px}" y="${py}" width="${pw}" height="${ph}" preserveAspectRatio="xMidYMin slice" clip-path="url(#subject-portrait)"/><rect x="${px+19}" y="${py+ph-52}" width="${pw-38}" height="42" rx="18" fill="#14253d"/><text x="${px+pw/2}" y="${py+ph-23}" text-anchor="middle" direction="rtl" font-size="24" fill="#fff6ea">${fanHtml(portraitName)}</text><text x="${px+pw/2}" y="${py+ph+25}" text-anchor="middle" direction="rtl" font-size="16" fill="#455970">${fanHtml(portraitCredit??"")}</text>`:"";
 const paper=surface?.paper??"#fdf7ee",dot=surface?.grainStep;
 const texture=dot?`<defs><pattern id="ref-grain" width="${dot}" height="${dot}" patternUnits="userSpaceOnUse"><circle cx="${dot/2}" cy="${dot/2}" r="${Math.max(1.7,dot*.13)}" fill="#362f3a" opacity=".092"/></pattern></defs><rect x="34" y="34" width="1012" height="${h-68}" rx="39" fill="url(#ref-grain)"/>`:"";
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${h}" viewBox="0 0 1080 ${h}" font-family="Vazirmatn, sans-serif"><rect width="1080" height="${h}" fill="#fcf1e4"/><rect x="30" y="30" width="1020" height="${h-60}" rx="42" fill="${paper}" stroke="#dac69d" stroke-width="3"/>${texture}<image href="${logoData}" x="868" y="${head-(story?12:26)}" width="133" height="102" preserveAspectRatio="xMidYMid meet"/><text x="834" y="${head+17}" text-anchor="end" direction="rtl" font-size="${story?61:56}" font-weight="700" fill="#85152a">${fanHtml(plan.title)}</text><text x="834" y="${head+69}" text-anchor="end" direction="rtl" font-size="30" fill="#95122b">${fanHtml(plan.period)}</text><path d="M85,${head+91} H997" stroke="#d7a752" stroke-width="4"/><g>${sectors}</g>${visualSubject}${linen}${storyNote}<text x="997" y="${footer}" text-anchor="end" direction="rtl" font-size="27" fill="#14253d">${fanHtml(plan.filing)}</text><text x="997" y="${footer+51}" text-anchor="end" direction="rtl" font-size="24" fill="#455970">نقل محتوا از منبع:</text><text x="768" y="${footer+51}" text-anchor="end" direction="ltr" font-size="24" fill="#14253d">${fanHtml(plan.sourceCredit)}</text><text x="997" y="${footer+93}" text-anchor="end" direction="rtl" font-size="24" fill="#455970">تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین</text><rect x="78" y="${footer+121}" width="924" height="53" rx="22" fill="#14253d"/><text x="270" y="${footer+155}" text-anchor="middle" fill="white" font-size="23">@radinnews</text><text x="794" y="${footer+155}" text-anchor="middle" fill="white" font-size="23">khabarradin.ir</text></svg>`;
 return {svg,version:FAN_REFERENCE_VERSION};
}
