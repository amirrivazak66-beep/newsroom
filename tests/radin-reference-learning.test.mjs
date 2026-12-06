import test from 'node:test';
import assert from 'node:assert/strict';
import {APPROVED_REFERENCE_EXAMPLES,chooseApprovedReference,rememberApprovedReference} from '../supabase/functions/radin-instagram-production/reference-learning.mjs';
const features={family:'map',profile:'telegram',encoding:'region-color',layout:'geographic',density:'medium'};
test('approved similar structure selects the right recipe even when data density changes',()=>{
 const found=chooseApprovedReference(features);
 assert.equal(found.recipeKey,'europe-reference-map');
 assert.equal(found.recipe.palette,'source');
 assert.equal(found.approvedExample,'radin-weather-map-telegram-approved');
});
test('family, encoding or delivery-profile changes are not silently approved or transferred',()=>{
 assert.equal(chooseApprovedReference({...features,family:'table'}),null);
 assert.equal(chooseApprovedReference({...features,encoding:'paired-cells'}),null);
 assert.equal(chooseApprovedReference({...features,profile:'story'},APPROVED_REFERENCE_EXAMPLES.filter(e=>e.features.profile!=='story')),null);
 assert.equal(chooseApprovedReference({...features,profile:'story'}).recipeKey,'europe-reference-map-story');
});
test('new teaching example requires approval and does not store raw content or exact numbers',()=>{
 const requested={id:'map-story-new',status:'pending',features:{...features,profile:'story'},recipe:'europe-reference-map-story',raw:'raw',data:[-18,13]};
 assert.throws(()=>rememberApprovedReference(APPROVED_REFERENCE_EXAMPLES,requested),/approval_required/);
 const ledger=rememberApprovedReference(APPROVED_REFERENCE_EXAMPLES,{...requested,status:'editor_approved'});
 assert.equal(chooseApprovedReference({...features,profile:'story'},ledger).recipeKey,'europe-reference-map-story');
 assert.deepEqual(Object.keys(ledger.at(-1)),['id','status','features','recipe']);
 assert.ok(!JSON.stringify(ledger).includes('raw'));
});
