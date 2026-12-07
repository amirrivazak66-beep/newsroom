import test from 'node:test';
import assert from 'node:assert/strict';
import {extractReferenceMaterial,materialForFan} from '../supabase/functions/radin-instagram-production/reference-material.mjs';
import {renderReferenceFan} from '../supabase/functions/radin-instagram-production/reference-fan.mjs';
const hash='a'.repeat(64),W=520,H=420;
const pixels=new Uint8Array(W*H*3);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){
 const k=(y*W+x)*3;
 const dark=x%17<=4&&y%17<=4;
 pixels.set(x<W/3&&y>H/4?[145+Math.floor(y/5),4+Math.floor(y/14),12+Math.floor(y/12)]:dark?[244,244,244]:[255,255,255],k);
}
const input={rgbBytes:pixels,width:W,height:H,sourceSha256:hash}, opts={family:'segmented-fan',rows:3};
test('real pixel sampling observes a red ramp and periodic paper without repasting original raster',()=>{
 const m=extractReferenceMaterial(input,opts);
 assert.equal(m.sectorColors.length,3);assert.equal(m.paperColor,'#ffffff');assert.equal(m.texture.kind,'periodic-light-grain');assert.ok(Math.abs(m.texture.periodRatio*W-17)<1);assert.ok(materialForFan(m,{sourceSha256:hash,count:3}).grainStep);
});
test('bind material to same media and row count',()=>{
 const m=extractReferenceMaterial(input,opts);
 for(const p of [{sourceSha256:'b'.repeat(64),count:3},{sourceSha256:hash,count:4}])assert.throws(()=>materialForFan(m,p),/material_evidence_invalid/);
});
test('reject unsafe colors, invalid texture period, and all-white source',()=>{
 const m=extractReferenceMaterial(input,opts);
 assert.throws(()=>materialForFan({...m,sectorColors:['#ffffff','url(https://outside.test)','transparent']},{sourceSha256:hash,count:3}),/material_evidence_invalid/);
 assert.throws(()=>materialForFan({...m,texture:{...m.texture,periodRatio:.8}},{sourceSha256:hash,count:3}),/texture_invalid/);
 assert.throws(()=>extractReferenceMaterial({...input,rgbBytes:new Uint8Array(pixels.length).fill(255)},opts),/color_unconfirmed/);
});
test('a reviewed texture requirement cannot be removed to get a passing preview',()=>{
 const media={storage_path:'img'};
 const job={source_revision:1,output_count:1,input_snapshot:{media:[media],source_name:'@src'},copy:{slides:[{index:1,unreadable:false,text:'First 40%\nSecond 35%\nThird 25%',text_fa:'اولی ۴۰٪\nدومی ۳۵٪\nسومی ۲۵٪'}],posters:[{source_index:1,headline:'نمودار'}],reference_visual:{encoding:'segmented-fan',family:'chart',reviewed:true,coverage:'complete',palette:'red',sourceIndex:1,sourceRevision:1,sourceCredit:'@src',mediaKey:'img',expectedRows:3,mediaSha256:hash,reviewedTextureRequired:true}}};
 assert.throws(()=>renderReferenceFan(job,'data:image/png;base64,AAAA'),/material_evidence_invalid/);
 const m=extractReferenceMaterial(input,opts);
 for(const profile of ['telegram','story']){
  const v=renderReferenceFan(job,'data:image/png;base64,AAAA',{material:m,profile});
  assert.equal((v.svg.match(/data-slice=/g)??[]).length,3);assert.doesNotMatch(v.svg,/ref-grain|<pattern/u);assert.equal((v.svg.match(/data-source-connector=/g)??[]).length,3);assert.match(v.svg,/linearGradient id="sector-finish-0"/u);assert.match(v.svg,/۴۰٪/);
 }
});
