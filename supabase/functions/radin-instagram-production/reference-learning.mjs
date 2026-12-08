/** Reviewed-example retrieval. It learns a style recipe from approved metadata,
 * not image pixels or factual values. Decisions can be reproduced and audited.
 */
const permitted = {
  family:new Set(["map","interval","chart","table","diagram"]),
  profile:new Set(["telegram","story"]),
  encoding:new Set(["region-color","measured-axis","paired-cells","steps","grouped-list","network"]),
  layout:new Set(["geographic","comparison","timeline","matrix","groups","flow"]),
  density:new Set(["short","medium","dense"]),
};
const recipeCatalog=Object.freeze({
  "editorial-attributed-illustrated-list":Object.freeze({family:"diagram",profile:"telegram",renderer:"reference:illustrated-list",palette:"source",showNumericOverlay:false,provenancePlacement:"footer"}),
  "europe-reference-map":Object.freeze({family:"map",profile:"telegram",renderer:"reference:map",palette:"source",showNumericOverlay:true}),
  "europe-reference-map-story":Object.freeze({family:"map",profile:"story",renderer:"reference:map",palette:"source",showNumericOverlay:true}),
  "editorial-interval-story":Object.freeze({family:"interval",profile:"story",renderer:"reference:interval",palette:"source",showNumericOverlay:true}),
  "editorial-illustrated-list-story":Object.freeze({family:"diagram",profile:"story",renderer:"reference:diagram",palette:"topic",showNumericOverlay:false}),
});
function visualFeatures(s){
 if(!s||Object.keys(permitted).some(k=>!permitted[k].has(s[k])))return null;
 return Object.fromEntries(Object.keys(permitted).map(k=>[k,s[k]]));
}
function normalizeExample(example){
 const features=visualFeatures(example?.features),recipe=recipeCatalog[example?.recipe];
 if(example?.status!=="editor_approved"||typeof example.id!=="string"||!/^[-_a-z0-9]{3,80}$/iu.test(example.id)||
   !features||!Object.hasOwn(recipeCatalog,example?.recipe)||!recipe||features.family!==recipe.family||features.profile!==recipe.profile)return null;
 return {id:example.id,status:"editor_approved",features,recipe:example.recipe};
}
export function rememberApprovedReference(ledger,example){
 const accepted=normalizeExample(example);
 if(!accepted)throw Error("reference_learning_editor_approval_required");
 return [...(ledger??[]).map(normalizeExample).filter(x=>x&&x.id!==accepted.id),accepted];
}
const initial=[
 {id:"radin-attributed-illustrated-sequence-approved",status:"editor_approved",features:{family:"diagram",profile:"telegram",encoding:"grouped-list",layout:"matrix",density:"dense"},recipe:"editorial-attributed-illustrated-list"},
 {id:"radin-weather-map-telegram-approved",status:"editor_approved",features:{family:"map",profile:"telegram",encoding:"region-color",layout:"geographic",density:"dense"},recipe:"europe-reference-map"},
 {id:"radin-weather-map-story-approved",status:"editor_approved",features:{family:"map",profile:"story",encoding:"region-color",layout:"geographic",density:"dense"},recipe:"europe-reference-map-story"},
 {id:"radin-relationship-interval-story-approved",status:"editor_approved",features:{family:"interval",profile:"story",encoding:"measured-axis",layout:"timeline",density:"dense"},recipe:"editorial-interval-story"},
 {id:"radin-illustrated-finance-story-approved",status:"editor_approved",features:{family:"diagram",profile:"story",encoding:"grouped-list",layout:"groups",density:"medium"},recipe:"editorial-illustrated-list-story"},
];
export const APPROVED_REFERENCE_EXAMPLES=Object.freeze(initial.map(e=>Object.freeze({...e,features:Object.freeze(e.features)})));
export function chooseApprovedReference(query,ledger=APPROVED_REFERENCE_EXAMPLES){
 const current=visualFeatures(query);
 if(!current)return null;
 const matches=(ledger??[]).map(normalizeExample).filter(e=>e&&e.features.family===current.family&&e.features.profile===current.profile)
 .map(e=>({e,score:0.60*(current.encoding===e.features.encoding)+0.30*(current.layout===e.features.layout)+0.10*(current.density===e.features.density)}))
 .filter(m=>m.score>=0.89).sort((a,b)=>b.score-a.score||a.e.id.localeCompare(b.e.id));
 if(!matches.length)return null;
 const [best,nearest]=matches;
 if(nearest?.e?.recipe!==undefined&&nearest.e.recipe!==best.e.recipe&&Math.abs(best.score-nearest.score)<0.10)return null;
 return {approvedExample:best.e.id,recipeKey:best.e.recipe,recipe:recipeCatalog[best.e.recipe],score:best.score};
}
