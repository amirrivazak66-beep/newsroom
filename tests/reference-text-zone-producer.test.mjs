import test from 'node:test';
import assert from 'node:assert/strict';
import {renderReferenceTextZones} from '../supabase/functions/radin-instagram-production/reference-text-zone-producer.mjs';
const makeFixture=()=>{
 const width=400,height=200,sourceRgb=new Uint8Array(width*height*3).fill(247);
 const fill=(x0,y0,x1,y1,tone)=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)for(let c=0;c<3;c++)sourceRgb[(y*width+x)*3+c]=tone};
 fill(31,130,130,175,40);
 for(let x=45;x<240;x+=14)fill(x,52,x+6,63,8);
 for(let x=50;x<205;x+=14)fill(x,101,x+4,111,12);
 const regions=[{index:1,original:'Total balances',x:32,y:39,w:245,h:38},{index:2,original:'SAVE THIS POST',x:35,y:91,w:198,h:32}];
 const labels=[{original:'Total balances',fa:'کل موجودی'},{original:'SAVE THIS POST',remove:true}];
 return {width,height,sourceRgb,regions,labels,protectedRegions:[{x:26,y:128,w:110,h:50}]};
};
const raster=async()=>{const p=new Uint8Array(400*200*4);for(let y=48;y<65;y++)for(let x=93;x<160;x++)p[(y*400+x)*4+3]=255;return p;};
test('deterministic raster changes only approved text regions, preserving protected graphics',async()=>{
 const f=makeFixture(),out=await renderReferenceTextZones({...f,rasterText:raster});
 assert.equal(out.regions[1].role,'removed-promo');
 assert.notDeepEqual(out.rgb,f.sourceRgb);
 for(let y=0;y<f.height;y++)for(let x=0;x<f.width;x++){
  if(f.regions.some(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h))continue;
  const i=(y*f.width+x)*3;
  assert.equal(out.rgb[i],f.sourceRgb[i]);assert.equal(out.rgb[i+1],f.sourceRgb[i+1]);assert.equal(out.rgb[i+2],f.sourceRgb[i+2]);
 }
});
test('refuses missing, misplaced, overlapping, and invented regions',async()=>{
 const f=makeFixture();
 for(const regions of [f.regions.slice(0,1),[{...f.regions[0],x:30,y:122},f.regions[1]],[f.regions[0],{...f.regions[1],x:34,y:45}],[{...f.regions[0],original:'Different source row'},f.regions[1]]])await assert.rejects(renderReferenceTextZones({...f,regions,rasterText:raster}),/coverage|binding/);
});
test('will not erase substantive content as promotion',async()=>{
 const f=makeFixture();
 f.regions[1].original=f.labels[1].original='Article concludes the dose is 10mg';
 await assert.rejects(renderReferenceTextZones({...f,rasterText:raster}),/translation_invalid/);
});
test('complex backgrounds are referred to review, not flattened',async()=>{
 const f=makeFixture();
 for(let x=31;x<277;x+=8)for(let y of [38,77])for(let c=0;c<3;c++)f.sourceRgb[(y*400+x)*3+c]=22;
 await assert.rejects(renderReferenceTextZones({...f,rasterText:raster}),/background_uncertain/);
});
test('clips do not silently pass and no paid work is undertaken',async()=>{
 const f=makeFixture();
 const clipped=async()=>{const a=await raster();a[(40*400+32)*4+3]=255;return a;};
 await assert.rejects(renderReferenceTextZones({...f,rasterText:clipped}),/clipped/);
});
test('refuses any screenshot or OCR receipt from another revision',async()=>{
 const {makeReferenceZonePackage}=await import('../supabase/functions/radin-instagram-production/reference-text-zone-producer.mjs');
 const bytes=new Uint8Array([0,5,12,22]);
 const d=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const jobs={output_count:1,input_snapshot:{media:[{}]},source_revision:4,provider_receipt:{_radin_visual_measurements:[{sha256:d,width:400,height:200}]}};
 let decoderCalls=0;const params={job:jobs,cachedBytes:bytes,ocr:{sourceRevision:3,sourceSha256:d,verifiedTextCoverage:true},decode:()=>decoderCalls++,encodePng:()=>null,verifyTextOnlyGraphic:()=>null};
 await assert.rejects(makeReferenceZonePackage(params),/evidence_missing/);
 assert.equal(decoderCalls,0);
});
