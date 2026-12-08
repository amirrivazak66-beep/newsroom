import {hasGraphicRebuild} from './graphic-rebuild.mjs';
import {resolveVisualFamily} from './visual-family.mjs';
// Fail closed before storing or sending a new template output. Existing carousel receipts are immutable.
export function isEditorialOutput(p,count){return count===1&&Boolean(resolveVisualFamily(p.graphic));}
export function assertEditorialOutput(svg,p){
 const photoAllowed=p.photo_usable===true&&!hasGraphicRebuild(p);
 const imageCount=(svg.match(/<image\b/g)||[]).length;
 if(!svg.includes('viewBox="0 0 1080 1350"')||!svg.includes('data-part="headline"')
  ||!svg.includes('data-part="topic"')||!svg.includes('clip-path="url(#editorial-title)"')
  ||!svg.includes('@RadinNews')||!svg.includes('khabarradin.ir')
  ||/textLength|lengthAdjust/.test(svg)||imageCount<1||imageCount>(photoAllowed?2:1)
  ||(hasGraphicRebuild(p)&&!/data-layer="(?:editorial-|rebuilt-)/.test(svg)))throw Error('poster_quality_blocked');
 return svg;
}
export function renderCheckedOutput({poster,count,make}){
 if(count===1&&poster.chart_needs_calibration)throw Error('poster_chart_needs_calibration');
 if(!isEditorialOutput(poster,count))return make(poster);
 try{return assertEditorialOutput(make(poster),poster);}catch(e){
  if(e?.message!=='poster_quality_blocked'||resolveVisualFamily(poster.graphic)?.route==='interval')throw e;
  // Do not retry a provider or reinsert the input raster. Use the same supported title and summary.
  const brief={...poster,photo_usable:false,graphic:{kind:'none',narrative:'digest',topic:poster.graphic.topic,title:'',unit:'',rows:[]}};
  return assertEditorialOutput(make(brief),brief);
 }
}
