import {renderReferenceFan} from "./reference-fan.mjs";
import {FAN_REFERENCE_LOGO} from "./reference-fan-logo.mjs";
import {selectReferenceRenderer} from "./reference-structure.mjs";
import {renderReferenceWeatherMap} from "./reference-weather-map.mjs";
import {chooseApprovedReference} from "./reference-learning.mjs";

export const REFERENCE_MAP_RENDER_VERSION="radin-reference-map-v1";
export function inferMapVisual(slide) {
  const raw=String(slide?.text??"").replace(/\\n/gu,"\n");
  if(!/\b(?:maps?|capitals?|capital cit(?:y|ies)|countries)\b|نقشه|پایتخت|کشورها|столиц/iu.test(raw))return false;
  return raw.split(/\r?\n/u).filter(x=>/^\s*[+−-]?[0-9۰-۹٠-٩]+(?:[.,٫][0-9۰-۹٠-٩]+)?\s*(?:°(?:\s*[CFcf])?|[%٪])?\s*$/u.test(x)).length>=3;
}
export function renderReferenceForJob({job,poster,atlas,logoData,profile="telegram",approvedRecipes}){
  const fan=renderReferenceFan(job,FAN_REFERENCE_LOGO,{profile});
  if(fan)return fan;
  const copy=job?.copy, ref=copy?.reference_visual;
  const slide=copy?.slides?.[poster?.source_index-1];
  const geographic=inferMapVisual(slide);
  if(!geographic&&ref?.family!=="map")return null;
  if(ref&&ref.family!=="map")throw Error("reference_visual_family_changed");
  if(!ref||ref.reviewed!==true||ref.sourceIndex!==poster.source_index||!ref.mediaKey||
    ref.mediaKey!==job.input_snapshot?.media?.[poster.source_index-1]?.storage_path||
    ref.dataUnit!=="celsius"||job.output_count!==1)
    throw Error("reference_map_needs_review");
  selectReferenceRenderer({
    declaredFamily:"map",outputFamily:"map",rendererAvailable:ref.atlas==="europe-50m"&&atlas?.shapeFamily==="map",
    structuredEvidence:Array.isArray(ref.readings)&&ref.readings.length>=3,
  });
  const remembered=chooseApprovedReference({
    family:"map",profile,encoding:"region-color",layout:"geographic",
    density:ref.readings.length>=24?"dense":ref.readings.length>=10?"medium":"short",
  },approvedRecipes);
  if(!remembered||remembered.recipe.renderer!=="reference:map"||remembered.recipe.palette!=="source")
    throw Error("reference_visual_recipe_needs_approval");
  const svg=renderReferenceWeatherMap({
    geometry:atlas,readings:ref.readings,palette:ref.palette,logoData,title:ref.title,period:ref.period,
    dateNote:ref.dateNote,sourceNote:ref.sourceNote,insetLabel:ref.insetLabel,profile,
  });
  return {svg,version:REFERENCE_MAP_RENDER_VERSION,styleExample:remembered.approvedExample};
}
