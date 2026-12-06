import test from 'node:test';
import assert from 'node:assert/strict';
import {assertEditorialHeading,referenceEditorialRecipe,verifiedPosterCredit,enrichPosterEditorialCopy} from '../supabase/functions/radin-instagram-production/editorial-reference-credit.mjs';
import {chooseApprovedReference} from '../supabase/functions/radin-instagram-production/reference-learning.mjs';
const source={source_name:'@Publisher123'};
const job={actor_id:42,item_id:'example-job',input_snapshot:source};
const draft={slides:[{visual_kind:'mixed',text:"Heading\n"+Array.from({length:10},(_,i)=>(i+1)+". Explanation longer than sixty six letters to cover a genuine illustrated source.").join("\n")}],posters:[{headline:"اگر این خوراکی‌ها را ناشتا بخورید",kicker:"تغذیه",body:"فشار خون"}]};
test('topic-only heading; no production notes or verified source handles in the heading',()=>{
 assert.doesNotThrow(()=>assertEditorialHeading(draft.posters[0],source));
 for(const field of ["headline","headline_top","headline_bottom","kicker"]){
  for(const noise of ["ترجمهٔ پست ارسالی","متن هر بند از منبع نقل شده است","نقل محتوا از منبع @publisher123","@publisher123 در این گزارش"]){
   assert.throws(()=>assertEditorialHeading({[field]:noise},source),/poster_reference_title_needs_review/);
  }
 }
});
test('learn the approved Telegram layout only, not author or content',()=>{
 const x=referenceEditorialRecipe(job,draft);
 assert.equal(x.approvedExample,"radin-attributed-illustrated-sequence-approved");
 assert.equal(x.provenancePlacement,"footer");
 assert.equal(x.keepSourceOrder,true);
 assert.equal(x.keepMeasurements,true);
 assert.equal(referenceEditorialRecipe(job,draft,{profile:"story"}),null);
 assert.equal(referenceEditorialRecipe(job,{...draft,slides:[{...draft.slides[0],visual_kind:"chart"}]}),null);
 assert.equal(chooseApprovedReference({family:"map",profile:"telegram",encoding:"region-color",layout:"geographic",density:"dense"}).recipeKey,"europe-reference-map");
});
test('only the exact verified account from the current imported item becomes a footer credit',async()=>{
 assert.deepEqual(verifiedPosterCredit(draft,source,["publisher123"]),{name:"@publisher123",placement:"footer",medicalNote:"این مطلب توصیهٔ پزشکی تحریریه نیست"});
 assert.equal(verifiedPosterCredit(draft,source,["wrong"]),null);
 assert.equal(verifiedPosterCredit(draft,source,["publisher123","other"]),null);
 assert.equal(verifiedPosterCredit(draft,{},["publisher123"]),null);
 const scopes=[];
 const db={from:()=>{const q={select:()=>q,eq:(k,v)=>(scopes.push([k,v]),q),limit:async()=>({data:[{username:"publisher123"}]})};return q;}};
 const copy=await enrichPosterEditorialCopy(db,job,draft);
 assert.deepEqual(scopes,[["item_id","example-job"],["actor_id",42],["state","complete"]]);
 assert.equal(copy.slides,draft.slides);assert.equal(copy.posters,draft.posters);
 assert.equal(copy.reference_footer.name,"@publisher123");
});
