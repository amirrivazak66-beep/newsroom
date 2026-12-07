// Material extraction describes pixels; it does not guess identity or reinterpret the editorial data.
export const MATERIAL_VERSION='radin-reference-material-v1';
const hex=x=>'#'+x.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
const rgb=x=>x.slice(1).match(/[a-f0-9]{2}/giu).map(v=>parseInt(v,16));
const lum=p=>.2126*p[0]+.7152*p[1]+.0722*p[2];
const med=a=>{const s=[...a].sort((a,b)=>a-b);return s[Math.floor(s.length/2)];};
const norm=(v,a,b)=>Math.max(a,Math.min(b,v));
const H=/^#[0-9a-f]{6}$/iu;
export function extractReferenceMaterial({rgbBytes,width,height,sourceSha256}, {family,rows}){
 if(!(rgbBytes instanceof Uint8Array)||!Number.isInteger(width)||!Number.isInteger(height)||width<80||height<80||width*height>12e6||rgbBytes.length!==width*height*3||!/^[a-f0-9]{64}$/u.test(sourceSha256??"")||family!=="segmented-fan"||!Number.isInteger(rows)||rows<3||rows>11)
  throw Error('reference_material_input_invalid');
 const sample=(x,y)=>{const a=(y*width+x)*3;return [rgbBytes[a],rgbBytes[a+1],rgbBytes[a+2]];};
 const front=[],paper=[];
 const pitch=Math.max(2,Math.floor(Math.min(width,height)/365));
 for(let y=pitch;y<height;y+=pitch)for(let x=pitch;x<width;x+=pitch){
  const [r,g,b]=sample(x,y), low=Math.min(r,g,b), high=Math.max(r,g,b);
  if(low>=215&&high-low<=22)paper.push([r,g,b]);
  if(r>=102&&r-g>=45&&r-b>=36&&r>=1.43*g&&r>=1.30*b)front.push([r,g,b]);
 }
 if(front.length<160||paper.length<160)throw Error('reference_material_color_unconfirmed');
 const vector=(xs)=>[0,1,2].map(k=>med(xs.map(x=>x[k])));
 const paperColor=hex(vector(paper)), neutral=lum(rgb(paperColor));
 front.sort((a,b)=>lum(a)-lum(b));
 const ramp=Array.from({length:rows},(_,i)=>{
  const fraction=.07+.85*i/(rows-1),k=Math.min(front.length-1,Math.floor(front.length*fraction)),d=Math.max(12,Math.floor(front.length*.011));
  const color=vector(front.slice(Math.max(0,k-d),Math.min(front.length,k+d+1)));
  return hex(color);
 });
 // Compare repeated low-amplitude gray variations across bright image areas;
 // opaque graphs, type and portraits do not contribute to this periodic signal.
 const lagStart=Math.max(5,Math.round(width*.010)),lagEnd=Math.max(lagStart+5,Math.round(width*.044));
 const stats=[];
 for(let lag=lagStart;lag<=lagEnd;lag++){
  let a=0,b=0,c=0,num=0;
  for(let y=7;y<height;y+=5)for(let x=6;x<width-lag-3;x+=5){
   const p=sample(x,y),q=sample(x+lag,y);if(Math.min(...p,...q)<222||Math.max(...p)-Math.min(...p)>13||Math.max(...q)-Math.min(...q)>13)continue;
   const d=norm(neutral-lum(p),-4,17), e=norm(neutral-lum(q),-4,17);
   a+=d*d;b+=e*e;c+=d*e;num++;
  }
  stats.push({lag,score:num>120&&a&&b?c/Math.sqrt(a*b):0});
 }
 const peaks=stats.filter((x,i)=>i>0&&i<stats.length-1&&x.score>stats[i-1].score&&x.score>=stats[i+1].score).sort((a,b)=>b.score-a.score);
 const strongest=peaks[0];
 const period=strongest&&strongest.score>=.56&&strongest.score-(peaks[1]?.score??0)>=.16?strongest.lag:null;
 return {version:MATERIAL_VERSION,sourceSha256,family,width,height,paperColor,sectorColors:ramp,
  texture:period?{kind:"periodic-light-grain",periodRatio:+(period/width).toFixed(4),strength:+strongest.score.toFixed(3)}:{kind:"unconfirmed"}};
}
export function materialForFan(plan,{sourceSha256,count}){
 if(!plan||plan.version!==MATERIAL_VERSION||plan.sourceSha256!==sourceSha256||plan.family!=="segmented-fan"||!H.test(plan.paperColor)||plan.sectorColors?.length!==count||!plan.sectorColors.every(x=>H.test(x))||
    !Number.isInteger(plan.width)||!Number.isInteger(plan.height)||plan.width<80||plan.height<80)
   throw Error('reference_material_evidence_invalid');
 const grain=plan.texture?.kind==="periodic-light-grain"?norm(Math.round(plan.texture.periodRatio*1080),12,48):null;
 if(grain!==null&&(!Number.isFinite(grain)||!Number.isFinite(plan.texture?.periodRatio)||plan.texture.periodRatio<.01||plan.texture.periodRatio>.065||!Number.isFinite(plan.texture?.strength)||plan.texture.strength<.56||plan.texture.strength>1))
  throw Error('reference_texture_invalid');
 return {paper:plan.paperColor,sectorColors:plan.sectorColors,grainStep:grain};
}
// Same-pass visual-AI hint for future receipts, not an instruction to fabricate texture.
export const MATERIAL_READING_GUIDANCE=" For each reference distinguish flat, periodic texture, gradient, and photographic material. Record where each observed texture occurs and how it relates to the focal subject and original layout. Unknown remains unknown. Preserve the reference's form and texture intent without copying its entire image, and keep measured chart data outside creative redraw. A texture on the background is not texture of the original chart itself; do not reproduce it by default. Keep sector finishes, boundaries and label relationships in the graphic, and integrate the focal person without a separate photo card.";
