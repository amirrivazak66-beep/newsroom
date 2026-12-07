import test from 'node:test';
import assert from 'node:assert/strict';
import {foreignLayoutIntent,verifyTextOnlyGraphic,renderForeignReferencePackage} from '../supabase/functions/radin-instagram-production/foreign-reference-default.mjs';
const a='a'.repeat(64),b='b'.repeat(64);
const language=(count,l='other')=>Array.from({length:count},(_,i)=>({index:i+1,source_language:l}));
function intent(N=1){return foreignLayoutIntent({sourceRevision:2,slides:language(N),topic:'economy',sourceName:'Smart Investment'});}
const brand={verifiedOfficial:true,logo:'data:image/png;base64,AAAA',channel:'@RadinNews',site:'khabarradin.ir'};
const asset=(i=1)=>({sourceRevision:2,sources:[{index:i,sourceSha256:a}],width:800,height:1000,minTextNativePx:85,reviewed:true,assetSha256:b,png:'data:image/png;base64,AAAA',variant:'approved-localized-excerpt',translated:true,reuseBasis:'owner-authorized'});
const localized={...asset(),variant:'original-graphic-localized',proof:{method:'text-only-pixels-v1',outsideChanged:0,translatedRegions:2}};
test('non-Persian slides route by count, but a foreign caption alone does not override Persian graphics',()=>{
 assert.equal(intent().mode,'visual-localization'); assert.equal(intent(2).mode,'visual-synthesis');assert.equal(intent(10).posterCount,1);
 assert.equal(foreignLayoutIntent({sourceRevision:2,slides:language(1,'fa'),captionLanguage:'other'}).mode,'existing-editorial');
 assert.throws(()=>intent(11),/input_invalid/);
});
test('source gets a Persian label and unverified claims stay explicitly attributed',()=>{
 assert.equal(intent().sourceLine,'منبع: Smart Investment');assert.match(intent().verificationNote,/تأیید نشده/);assert.equal(intent().autoPublish,false);
 assert.equal(foreignLayoutIntent({sourceRevision:2,slides:language(1),verification:'independently-verified'}).verificationNote,'');
});
test('only localization regions can change and every requested text block must change',()=>{
 const sourceRgb=new Uint8Array(20*20*3),localizedRgb=sourceRgb.slice();
 const regions=[{id:'one',role:'localized-text',language:'fa',translation:'نمودار',x:3,y:3,w:3,h:3}];
 localizedRgb[(3*20+3)*3]=240;
 const x={sourceRgb,localizedRgb,width:20,height:20,regions,expectedTextIds:['one']};
 assert.equal(verifyTextOnlyGraphic(x).outsideChanged,0);
 assert.throws(()=>verifyTextOnlyGraphic({...x,localizedRgb:sourceRgb}),/excessive_or_empty/);
 assert.throws(()=>verifyTextOnlyGraphic({...x,protectedRegions:[{x:3,y:3,w:2,h:2}]}),/zone_invalid/);
 localizedRgb[0]=1;assert.throws(()=>verifyTextOnlyGraphic(x),/pixels_changed/);
});
test('the graphic remains a single unwarped image beneath the Radin branding for both formats',()=>{
 const out=renderForeignReferencePackage({intent:intent(),assets:[localized],sourceDigests:[a],brand});
 assert.equal(out.telegram.height,1350);assert.equal(out.story.height,1920);
 assert.match(out.story.svg,/preserveAspectRatio="xMidYMid meet"/);assert.match(out.story.svg,/منبع: Smart Investment/);
 assert.match(out.story.svg,/RadinNews/); assert.match(out.telegram.svg,/khabarradin.ir/);
 assert.equal([...out.telegram.svg.matchAll(/data-slides=/g)].length,1);
});
for(const size of [2,6,10])test(size+' slides retain the full selection in one branded poster',()=>{
 const slides=Array.from({length:size},(_,i)=>asset(i+1));
 const q={intent:intent(size),assets:slides,sourceDigests:Array(size).fill(a),title:'پرتفوی برکشایر',summary:'خلاصهٔ اطلاعات گرافیک',brand};
 const out=renderForeignReferencePackage(q);
 assert.equal(out.story.outputCount,1);assert.equal([...out.story.svg.matchAll(/data-slides=/g)].length,size);
 assert.notEqual(out.telegram.svg,out.story.svg);
 assert.throws(()=>renderForeignReferencePackage({...q,assets:slides.slice(0,-1)}),/coverage_missing/);
});
test('unproven images, missing permission and wrong source revisions cannot release a graphic',()=>{
 const q={intent:intent(),assets:[localized],sourceDigests:[a],brand};
 for(const patch of [{reviewed:false},{sourceRevision:3},{sources:[{index:1,sourceSha256:b}]}])assert.throws(()=>renderForeignReferencePackage({...q,assets:[{...localized,...patch}]}),/asset_mismatch/);
 assert.throws(()=>renderForeignReferencePackage({...q,assets:[{...localized,reuseBasis:'unknown'}]}),/reuse_needs_review/);
 assert.throws(()=>renderForeignReferencePackage({...q,assets:[{...localized,proof:null}]}),/pixel_proof_missing/);
});
