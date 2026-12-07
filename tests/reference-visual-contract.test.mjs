import test from 'node:test';
import assert from 'node:assert/strict';
import {checkReferenceVisualContract as check} from '../supabase/functions/radin-instagram-production/reference-visual-contract.mjs';
function fixture(n,aspect='4:5'){
 const mediaKeys=Array.from({length:n},(_,i)=>'fixture:'+i);
 const inventory=mediaKeys.map((mediaKey,i)=>({mediaKey,slide:i+1,family:'collage',observed:true,
   anchors:['subject','silhouette','material','label-association'],visualTraits:['light-ground','ingredient-colors','colored-labels']}));
 return {sourceRevision:7,mediaKeys,inventory,draft:{sourceRevision:7,aspect,units:inventory.map(v=>({...v,rebuilt:true,anchors:[...v.anchors],visualTraits:[...v.visualTraits]}))}};
}
for(const count of [1,6,10])for(const aspect of ['4:5','9:16'])test(`same guard for ${count} input(s), ${aspect}`,()=>{
 assert.deepEqual(check(fixture(count,aspect)),{state:'eligible_for_preview',sourceRevision:7,covered:count,aspect});
});
test('a dark grid of cards and outline icons cannot stand in for the collage',()=>{
 const d=fixture(6);d.draft.units[0].family='diagram';d.draft.units[0].visualTraits=['generic-dark-grid'];
 assert.throws(()=>check(d),/reference_visual_fidelity_required/);
});
test('not seeing the reference cannot pass as a reviewed visual inventory',()=>{
 const d=fixture(1);d.inventory[0].observed=false;
 assert.throws(()=>check(d),/reference_visual_inventory_incomplete/);
});
test('dropping any source slide forces review rather than silently losing it',()=>{
 const d=fixture(6);d.draft.units.pop();
 assert.throws(()=>check(d),/reference_visual_coverage_incomplete/);
});
test('approved output is revision-bound, and using raw source is not a rebuild',()=>{
 const d=fixture(1);d.draft.sourceRevision=6;
 assert.throws(()=>check(d),/reference_visual_draft_stale/);
 d.draft.sourceRevision=7;d.draft.includesRawSourceImage=true;
 assert.throws(()=>check(d),/reference_visual_fidelity_required/);
});
test('photo labels without verified framing are not visual evidence',()=>{
 const d=fixture(1);d.inventory[0].family='photo';d.inventory[0].anchors=['subject'];
 assert.throws(()=>check(d),/reference_visual_inventory_incomplete/);
});
