/** Validate visual continuity independently of slide count and output aspect ratio.
 * All inputs are reviewer/renderer attestations, not raw OCR text or user prompts.
 */
const family=new Set(['photo','cutout','collage','map','diagram','timeline','table','chart','text']);
const mandatory={
  photo:['subject','framing'],cutout:['subject','silhouette'],
  collage:['subject','silhouette','material','label-association'],
  map:['geometry','legend','label-association'],diagram:['geometry','relationships'],
  timeline:['sequence','label-association'],table:['row-column','label-association'],
  chart:['axes','label-association'],text:['hierarchy'],
};
const directions=new Set(['4:5','9:16']);
function fail(code) {throw new Error(code);}
function tokens(x) {return Array.isArray(x)&&x.every(v=>typeof v==='string'&&v.trim().length>0)&&new Set(x).size===x.length;}
export function checkReferenceVisualContract({mediaKeys,inventory,draft,sourceRevision}) {
  if(!tokens(mediaKeys)||mediaKeys.length<1||mediaKeys.length>10||!Number.isSafeInteger(sourceRevision)||sourceRevision<1)
    fail('reference_source_invalid');
  if(!Array.isArray(inventory)||inventory.length!==mediaKeys.length)
    fail('reference_visual_inventory_incomplete');
  if(!draft||draft.sourceRevision!==sourceRevision||!directions.has(draft.aspect))
    fail('reference_visual_draft_stale');
  if(draft.generic===true||draft.includesRawSourceImage===true)
    fail('reference_visual_fidelity_required');
  if(!Array.isArray(draft.units)||draft.units.length!==mediaKeys.length)
    fail('reference_visual_coverage_incomplete');
  const units=new Map(draft.units.map(u=>[u?.slide,u]));
  if(units.size!==mediaKeys.length)fail('reference_visual_coverage_incomplete');
  for(let i=0;i<inventory.length;i++){
    const source=inventory[i], slide=i+1, u=units.get(slide);
    if(source?.slide!==slide||source.mediaKey!==mediaKeys[i]||source.observed!==true||!family.has(source.family)||
       !tokens(source.anchors)||!mandatory[source.family].every(a=>source.anchors.includes(a))||
       !tokens(source.visualTraits)||!source.visualTraits.length)
       fail('reference_visual_inventory_incomplete');
    if(!u||u.mediaKey!==mediaKeys[i]||u.family!==source.family||u.rebuilt!==true||
       !tokens(u.anchors)||!source.anchors.every(a=>u.anchors.includes(a))||
       !tokens(u.visualTraits)||!source.visualTraits.every(a=>u.visualTraits.includes(a)))
       fail('reference_visual_fidelity_required');
  }
  return {state:'eligible_for_preview',sourceRevision,covered:mediaKeys.length,aspect:draft.aspect};
}
