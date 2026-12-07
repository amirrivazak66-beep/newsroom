import {planVisualProfiles} from "./visual-intake.mjs";

// A compiler for trusted review artifacts, not an SVG sanitizer for pasted source files.
// Geometry is emitted from typed primitives; unknown pictures or unsupported commands fail.
const families=Object.freeze({
 photo:["path","rect","circle"],cutout:["path"],collage:["path","rect","circle"],map:["path"],
 diagram:["line","path"],timeline:["line","rect"],table:["line","rect"],chart:["path","line","rect"],text:["text"],
 mixed:["path","line","rect","circle"]
});
const validColor=v=>typeof v==="string"&&/^#[a-f0-9]{6}$/iu.test(v);
const xml=x=>String(x).replace(/[&<>"']/gu,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
const n=x=>Number.isFinite(x)&&x>=0&&x<=1000;
const allowedPath=/^(?:[MLQAZCQHVLSTmlqazchvst0-9.,\s-])+$/u;
function draw(el,colors){
 const {type,fill,stroke}=el??{};
 const color=(x)=>x===undefined?"none":validColor(x)&&colors.has(x.toLowerCase())?x:null;
 const F=color(fill),S=color(stroke);
 if(F===null||S===null)throw Error("visual_group_palette_not_reviewed");
 const style=` fill="${F}" stroke="${S}" stroke-width="4"`;
 if(type==="rect"&&[el.x,el.y,el.w,el.h].every(n)&&el.w>0&&el.h>0&&el.x+el.w<=1000&&el.y+el.h<=1000)
  return `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}"${style}/>`;
 if(type==="circle"&&[el.x,el.y,el.r].every(n)&&el.r>0&&el.x>=el.r&&el.y>=el.r&&el.x+el.r<=1000&&el.y+el.r<=1000)
  return `<circle cx="${el.x}" cy="${el.y}" r="${el.r}"${style}/>`;
 if(type==="line"&&[el.x,el.y,el.x2,el.y2].every(n)&&S!=="none"&&(el.x!==el.x2||el.y!==el.y2))
  return `<path d="M${el.x} ${el.y} L${el.x2} ${el.y2}"${style}/>`;
 // Numeric path primitives require a bounded viewbox; the final viewport is clipped.
 if(type==="path"&&typeof el.d==="string"&&el.d.length<=2500&&allowedPath.test(el.d)&&/^\s*[Mm]/u.test(el.d)&&
    (el.d.match(/-?\d+(?:\.\d+)?/gu)??[]).every(x=>Math.abs(Number(x))<=1500))
  return `<path d="${xml(el.d)}"${style}/>`;
 if(type==="text"&&[el.x,el.y,el.size].every(n)&&el.size>=38&&el.size<=220&&F!=="none"&&typeof el.text==="string"&&el.text.trim()&&
    Array.from(el.text).length<=72&&el.x-Array.from(el.text).length*el.size*0.31>=0&&el.x+Array.from(el.text).length*el.size*0.31<=1000&&!/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(el.text))
  return `<text x="${el.x}" y="${el.y}" font-size="${el.size}" text-anchor="middle" direction="rtl"${style}>${xml(el.text)}</text>`;
 throw Error("visual_group_primitive_invalid");
}
function approvedPanel(record,panel,inventory){
 const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
 if(!record||record.reviewed!==true||record.sourceRevision!==inventory.sourceRevision||!Array.isArray(record.positions)||!same(record.positions,panel.positions)||
   !Array.isArray(record.sources)||record.sources.length!==panel.positions.length||!Array.isArray(record.elements)||record.elements.length<1||record.elements.length>60)
  throw Error("visual_group_review_required");
 const sources=panel.positions.map(x=>inventory.slides[x-1]);
 const allPalette=new Set(sources.flatMap(x=>x.palette));
 for(let k=0;k<sources.length;k++){
  const src=sources[k],anchor=record.sources[k],groupEls=record.elements.filter(x=>x.sourcePosition===src.position);
  if(anchor?.position!==src.position||anchor.mediaKey!==src.sourceKey||anchor.sha256!==src.digest||anchor.family!==src.family||
     !groupEls.length||!groupEls.some(x=>families[src.family]?.includes(x.type)))
    throw Error("visual_group_coverage_invalid");
  if(src.elements.some(x=>["label","legend","data-grid"].includes(x.role))&&!groupEls.some(x=>x.type==="text"))
    throw Error("visual_group_label_required");
 }
 if(record.elements.some(x=>!panel.positions.includes(x?.sourcePosition)))throw Error("visual_group_coverage_invalid");
 return record.elements.map(x=>draw(x,allPalette)).join("");
}
// A renderer result is ready for private QA only; publication is never triggered here.
export function compileReviewedAlbum(inventory,records,{rendererIds,groups,headline,logoData}){
 const plan=planVisualProfiles(inventory,{rendererIds,groups});
 if(plan.state!=="planned")return {state:"review",issues:plan.issues};
 if(typeof headline!=="string"||!headline.trim()||Array.from(headline).length>45||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/u.test(logoData??""))throw Error("visual_board_heading_or_logo_invalid");
 if(!Array.isArray(records)||records.length!==plan.telegram.panels.length)throw Error("visual_group_coverage_invalid");
 const output={state:"ready_for_visual_qa",sourceRevision:inventory.sourceRevision};
 for(const profile of ["telegram","story"]){
  const grid=plan[profile], isStory=profile==="story";
  const blocks=grid.panels.map((p,i)=>{
   const record=records[i], picture=approvedPanel(record,p,inventory);
   const ratio=Number(record.aspect??1);
   if(!Number.isFinite(ratio)||ratio<0.25||ratio>4)throw Error("visual_group_aspect_invalid");
   const fitW=Math.floor(Math.min(p.width,p.height*ratio)),fitH=Math.floor(fitW/ratio),minPx=20;
   if(record.elements.some(el=>el.type==="text"&&el.size*Math.min(fitW,fitH)/1000<minPx))
    throw Error("visual_album_text_would_be_unreadable");
   return `<svg data-slides="${p.positions.join(",")}" x="${p.x+Math.floor((p.width-fitW)/2)}" y="${p.y+Math.floor((p.height-fitH)/2)}" width="${fitW}" height="${fitH}" viewBox="0 0 1000 1000" overflow="hidden" preserveAspectRatio="xMidYMid meet">${picture}</svg>`;
  }).join("");
  const hx=isStory?214:110, logoY=isStory?185:63, signatureY=grid.height-(isStory?154:63);
  output[profile]={width:grid.width,height:grid.height,svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${grid.width}" height="${grid.height}" viewBox="0 0 ${grid.width} ${grid.height}" font-family="Vazirmatn"><rect width="${grid.width}" height="${grid.height}" fill="#fcf1e4"/><rect x="28" y="28" width="${grid.width-56}" height="${grid.height-56}" rx="40" fill="#fdf7ee" stroke="#dac69d" stroke-width="3"/><image href="${logoData}" x="862" y="${logoY}" width="155" height="114"/><text x="828" y="${hx+36}" text-anchor="end" direction="rtl" font-size="54" fill="#14253d">${xml(headline)}</text>${blocks}<text x="540" y="${signatureY}" text-anchor="middle" direction="rtl" font-size="24" fill="#14253d">تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین</text></svg>`};
 }
 return output;
}
