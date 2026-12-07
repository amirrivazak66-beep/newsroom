import {extractReferenceMaterial} from "./reference-material.mjs";
import {renderReferenceFan,reviewedFanPlan} from "./reference-fan.mjs";
/** Compose exact source-derived treatment without rewriting or repasting data. */
export function buildMaterialPreview({job,decodedImage,logoData,portrait,portraitName,portraitCredit,portraitClip,contextNote}){
 const ref=job?.copy?.reference_visual;
 if(decodedImage?.sourceSha256!==ref?.mediaSha256)throw Error("reference_material_source_changed");
 const checked=reviewedFanPlan(job);
 if(!checked)throw Error("reference_material_recipe_missing");
 const material=extractReferenceMaterial(decodedImage,{family:"segmented-fan",rows:checked.rows.length});
 const renderOptions={portrait,portraitName,portraitCredit,portraitClip,contextNote,material};
 return {material,telegram:renderReferenceFan(job,logoData,{...renderOptions,profile:"telegram"}),
  story:renderReferenceFan(job,logoData,{...renderOptions,profile:"story"})};
}
