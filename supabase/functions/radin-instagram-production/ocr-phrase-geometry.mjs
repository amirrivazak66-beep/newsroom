// Combine independent OCR passes and bind every saved phrase to exact words on the source image.
const key=(x)=>String(x??"").normalize("NFKC").replace(/^[|]$/u,"I").toLowerCase().replace(/[^a-z0-9]/g,"");
const GEOM=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
export function readOcrWords(tsv){
 const out=[];
 for(const raw of String(tsv).split(/\r?\n/u)){
  const r=raw.split("\t");if(r[0]!=="5"||r.length<12)continue;
  const [x,y,w,h,confidence]=r.slice(6,11).map(Number), token=key(r.slice(11).join("\t"));
  if(![x,y,w,h,confidence].every(Number.isFinite)||!token||confidence<40||x<0||y<0||w<4||h<8)continue;
  out.push({x,y,w,h,confidence,token});
 }
 return out;
}
export function localizePhraseBoxes({sources,translations,ocrPasses,width,height}){
 if(!Array.isArray(sources)||sources.length<1||sources.length>36||translations?.length!==sources.length||!Array.isArray(ocrPasses)||ocrPasses.length<1||ocrPasses.length>4||
  !Number.isInteger(width)||!Number.isInteger(height)||width<20||height<20)throw Error('phrase_geometry_input_invalid');
 const words=[];
 for(const pass of ocrPasses)for(const w of readOcrWords(pass)){
  if(w.x+w.w>width||w.y+w.h>height)continue;
  if(words.some(p=>p.token===w.token&&GEOM(p,w)>.56*Math.min(p.w*p.h,w.w*w.h)))continue;
  words.push(w);
 }
 const used=new Set();
 const groups=sources.map((phrase,index)=>({index,tokens:String(phrase).split(/\s+/u).map(key).filter(Boolean)})).sort((a,b)=>b.tokens.length-a.tokens.length);
 const result=[];
 for(const group of groups){
  if(!group.tokens.length||group.tokens.length>30||typeof translations[group.index]!=="string"||!translations[group.index].trim())throw Error("phrase_geometry_input_invalid");
  let best=null,visits=0;
  const search=(path,score)=>{
   if(++visits>21000)return;
   if(path.length===group.tokens.length){if(!best||best.score<score)best={path:[...path],score};return;}
   const l=path.at(-1),first=path[0];
   for(let i=0;i<words.length;i++){
    const c=words[i];if(c.token!==group.tokens[path.length]||used.has(c)||path.includes(c))continue;
    if(l){
     const h=Math.max(16,Math.min(l.h,c.h)),dy=(c.y+c.h/2)-(l.y+l.h/2);
     if(Math.max(l.h,c.h)>Math.min(l.h,c.h)*2.8)continue;
     const same=Math.abs(dy)<h*.69&&c.x>=l.x+l.w*.72&&c.x-l.x-l.w<Math.max(76,h*2.35);
     const next=dy>h*.64&&dy<Math.max(55,h*2.35)&&Math.abs(c.x-first.x)<Math.max(108,h*3.1)&&c.x<l.x+l.w*.55;
     if(!same&&!next)continue;
     if(Math.abs(c.x-first.x)>width*.52||c.y-first.y>height*.26)continue;
     search([...path,c],score+c.confidence-(next?15:Math.max(0,c.x-l.x-l.w)*.11));
    }else search([c],c.confidence);
   }
  };
  search([],0);
  if(!best)throw Error('phrase_geometry_missing_'+(group.index+1));
  for(const w of best.path)used.add(w);
  const x=Math.max(0,Math.min(...best.path.map(w=>w.x))-8),y=Math.max(0,Math.min(...best.path.map(w=>w.y))-8);
  const right=Math.min(width,Math.max(...best.path.map(w=>w.x+w.w))+8),bottom=Math.min(height,Math.max(...best.path.map(w=>w.y+w.h))+7);
  result.push({index:group.index+1,source:sources[group.index],translation:translations[group.index],x,y,w:right-x,h:bottom-y,
   wordBoxes:best.path.map(w=>({x:w.x,y:w.y,w:w.w,h:w.h}))});
 }
 result.sort((a,b)=>a.index-b.index);
 if(result.some((a,i)=>result.slice(0,i).some(b=>GEOM(a,b)>0)))throw Error('phrase_geometry_overlap');
 return result;
}
