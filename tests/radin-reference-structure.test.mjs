import test from 'node:test';
import assert from 'node:assert/strict';
import {selectReferenceRenderer,validateReferenceMap} from '../supabase/functions/radin-instagram-production/reference-structure.mjs';
import {renderReferenceForJob,inferMapVisual} from '../supabase/functions/radin-instagram-production/reference-output-router.mjs';
import {REFERENCE_WEATHER_PALETTE} from '../supabase/functions/radin-instagram-production/reference-weather-map.mjs';
const atlas={width:1018,height:880,shapeFamily:"map",regions:{GBR:"M10 10L50 10L50 50Z",BGR:"M50 50L90 50L90 90Z",FRA:"M80 80L90 80L90 90Z"}};
const rows=[
 {region:"GBR",value:13,band:"warmest",anchor:[260,280],evidence:"map-label-britain"},
 {region:"BGR",value:-18,band:"coldest",anchor:[560,615],evidence:"map-label-bulgaria"},
 {region:"FRA",value:6,band:"warm",anchor:[450,420],evidence:"map-label-france"},
];
const ref={family:"map",atlas:"europe-50m",reviewed:true,sourceIndex:1,mediaKey:"sample-map-file",dataUnit:"celsius",readings:rows};
const job={output_count:1,input_snapshot:{media:[{storage_path:"sample-map-file"}]},copy:{reference_visual:ref,slides:[{text:"Capital cities map\n13°\n-18°\n6°"}]}};
const logo="data:image/png;base64,AAAA";
const poster={source_index:1};
test('semantic source types cannot silently turn into another chart type or generic cards',()=>{
 for(const family of ['map','interval','chart','table','diagram']){
  assert.equal(selectReferenceRenderer({declaredFamily:family,outputFamily:family,rendererAvailable:true,structuredEvidence:true}),"reference:"+family);
  if(family!=='table')assert.throws(()=>selectReferenceRenderer({declaredFamily:family,outputFamily:'table',rendererAvailable:true,structuredEvidence:true}),/family_changed/);
 }
 assert.throws(()=>selectReferenceRenderer({declaredFamily:'map',outputFamily:'map',rendererAvailable:false,structuredEvidence:true}),/renderer_unavailable/);
});
test('recognized map cannot pass when its reviewed reference data is missing or bound to another file',()=>{
 assert.ok(inferMapVisual(job.copy.slides[0]));
 assert.throws(()=>renderReferenceForJob({job:{...job,copy:{slides:job.copy.slides}},poster,atlas,logoData:logo}),/map_needs_review/);
 assert.throws(()=>renderReferenceForJob({job:{...job,input_snapshot:{media:[{storage_path:"another"}]}},poster,atlas,logoData:logo}),/map_needs_review/);
});
test('reference colors and every anchored value survive the fresh vector render; the source bitmap is not pasted',()=>{
 const {svg}=renderReferenceForJob({job,poster,atlas,logoData:logo});
 assert.match(svg,/data-region="GBR"[^>]+fill="#fc9a99"/u);
 assert.match(svg,/data-region="BGR"[^>]+fill="#081c57"/u);
 assert.match(svg,/data-measure="BGR"/u);
 assert.match(svg,/−۱۸°/u);
 assert.equal((svg.match(/<image\b/gu)??[]).length,1);
});
test('map blocks unverified and ambiguous data rather than assigning a value to the wrong geography',()=>{
 for(const broken of [[...rows,{...rows[0],value:9}],[...rows.slice(0,2),{...rows[2],region:'ZZZ'}],[...rows.slice(0,2),{...rows[2],evidence:rows[1].evidence}]]){
  assert.throws(()=>validateReferenceMap(atlas,broken,REFERENCE_WEATHER_PALETTE),/evidence_missing_or_duplicate/);
 }
});

test('Europe weather case renders 51 traceable entries with the original extremes and geographic centerpiece',async()=>{
 const fs=await import('node:fs/promises');
 const geo=JSON.parse(await fs.readFile(new URL('../supabase/functions/radin-instagram-production/ref-data/europe-50m-reference.json',import.meta.url)));
 const measured=JSON.parse(await fs.readFile(new URL('fixtures/radin-reference/weather-europe-reviewed-readings.json',import.meta.url)));
 const candidate={...job,copy:{...job.copy,reference_visual:{...ref,readings:measured}}};
 const {svg}=renderReferenceForJob({job:candidate,poster,atlas:geo,logoData:logo});
 assert.equal(measured.length,51);
 assert.equal((svg.match(/data-measure=/gu)??[]).length,51);
 assert.equal(new Set(measured.map(m=>m.evidence)).size,51);
 assert.ok(measured.some(m=>m.region==='GRL'&&m.value===-7));
 assert.ok(measured.some(m=>m.region==='GBR'&&m.value===13&&m.band==='warmest'));
 assert.ok(measured.some(m=>m.region==='BGR'&&m.value===-18&&m.band==='coldest'));
 assert.ok(!/MAPSNACKS/u.test(svg));
});

test('Story has a distinct 9:16 layout and uses only its own approved reference recipe',async()=>{
 const fs=await import('node:fs/promises');
 const {APPROVED_REFERENCE_EXAMPLES,rememberApprovedReference}=await import('../supabase/functions/radin-instagram-production/reference-learning.mjs');
 const geo=JSON.parse(await fs.readFile(new URL('../supabase/functions/radin-instagram-production/ref-data/europe-50m-reference.json',import.meta.url)));
 const measured=JSON.parse(await fs.readFile(new URL('fixtures/radin-reference/weather-europe-reviewed-readings.json',import.meta.url)));
 const caseSpec={...job,copy:{...job.copy,reference_visual:{...ref,readings:measured,period:'بازهٔ آزمایشی مستقل'}}};
 const call={job:caseSpec,atlas:geo,poster,logoData:logo,profile:'story'};
 assert.throws(()=>renderReferenceForJob({...call,approvedRecipes:APPROVED_REFERENCE_EXAMPLES.filter(e=>e.features.profile!=='story')}),/recipe_needs_approval/);
 const ledger=rememberApprovedReference(APPROVED_REFERENCE_EXAMPLES,{id:'verified-story-test',status:'editor_approved',profile:'story',features:{family:'map',profile:'story',encoding:'region-color',layout:'geographic',density:'dense'},recipe:'europe-reference-map-story'});
 const {svg}=renderReferenceForJob({...call,approvedRecipes:ledger});
 assert.match(svg,/width="1080" height="1920"/u);
 assert.match(svg,/ref-map-story/u);
 assert.equal((svg.match(/data-measure=/gu)??[]).length,51);
 assert.match(svg,/بازهٔ آزمایشی مستقل/u);
 assert.doesNotMatch(svg,/دسامبر ۲۰۲۶/u);
});
