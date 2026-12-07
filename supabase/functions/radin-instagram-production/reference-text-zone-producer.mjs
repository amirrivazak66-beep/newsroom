/**
 * Deterministic reference-art producer for a single verified flat-background slide.
 * Bounds come from the original visual read or a separate verified OCR reader.
 * Hosts supply image decoding and a transparent Persian text rasterizer.
 */
const normalize=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const allowedRemoval=s=>/^(?:like (?:this|the) post|save (?:this|the) post|follow us for more|این پست را ذخیره کنید|لایک کنید|برای مطالب بیشتر ما را دنبال کنید)[.!؟]?$/iu.test(normalize(s));
const html=s=>String(s).replace(/[&<>"']/gu,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
const B=(r,w,h)=>r&&[r.x,r.y,r.w,r.h].every(Number.isInteger)&&r.x>=1&&r.y>=1&&r.w>=13&&r.h>=11&&r.x+r.w<w&&r.y+r.h<h;
const overlap=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
function median(a){a.sort((x,y)=>x-y);return a[a.length>>1]}
function near(p,a,delta){return Math.max(Math.abs(p[0]-a[0]),Math.abs(p[1]-a[1]),Math.abs(p[2]-a[2]))<=delta}
const px=(a,w,x,y)=>{const i=(y*w+x)*3;return [a[i],a[i+1],a[i+2]]};
function colorHint(rgb,w,r){
 const side=[];const add=(x,y)=>side.push(px(rgb,w,x,y));
 for(let x=r.x-1;x<=r.x+r.w;x+=2){add(x,r.y-1);add(x,r.y+r.h)}
 for(let y=r.y-1;y<=r.y+r.h;y+=2){add(r.x-1,y);add(r.x+r.w,y)}
 const bg=[0,1,2].map(c=>median(side.map(q=>q[c])));
 if(side.filter(p=>near(p,bg,22)).length/side.length<.90)throw Error('reference_zone_background_uncertain');
 return bg;
}
function makePlan({width,height,labels,regions,protectedRegions}){
 if(!Array.isArray(labels)||!Array.isArray(regions)||labels.length!==regions.length||labels.length<1||labels.length>48)
   throw Error('reference_zone_coverage_missing');
 if(!Array.isArray(protectedRegions)||protectedRegions.some(b=>!B(b,width,height)))throw Error('reference_zone_protection_invalid');
 const seen=new Set(), plan=[];
 for(const raw of regions){
  const k=raw?.index,l=labels[k-1];
  if(!Number.isInteger(k)||seen.has(k)||!l||normalize(raw.original)!==normalize(l.original)||
     !B(raw,width,height)||raw.w*raw.h>width*height*.22||protectedRegions.some(x=>overlap(x,raw))||
     plan.some(x=>overlap(x,raw)))throw Error('reference_zone_binding_invalid');
  seen.add(k);
  if(l.remove===true?!allowedRemoval(l.original):typeof l.fa!=='string'||!l.fa.trim()||l.fa.length>180)throw Error('reference_zone_translation_invalid');
  plan.push({...raw,l});
 }
 if(plan.every(p=>p.l.remove===true)||plan.reduce((sum,z)=>sum+z.w*z.h,0)>width*height*.38)throw Error('reference_zone_artwork_missing');
 return plan;
}
function luma(p){return .2126*p[0]+.7152*p[1]+.0722*p[2]}
function inkAt(rgb,width,r,bg){
 const dark=luma(bg)>135;
 let ink=0;
 for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
  const p=px(rgb,width,x,y),contrast=(luma(p)-luma(bg))*(dark?-1:1);
  if(contrast>39)ink++;
 }
 const fraction=ink/(r.w*r.h);
 if(fraction<.016||fraction>.54)throw Error('reference_zone_text_uncertain');
 return dark?'#15242c':'#fffdf7';
}
export async function renderReferenceTextZones({sourceRgb,width,height,labels,regions,protectedRegions=[],rasterText}){
 if(!(sourceRgb instanceof Uint8Array)||!Number.isInteger(width)||!Number.isInteger(height)||width<80||height<80||
    width*height>4200000||sourceRgb.length!==width*height*3||typeof rasterText!=='function')throw Error('reference_zone_image_invalid');
 // Validate every region before output mutation. Never erase artwork to make content fit.
 const plan=makePlan({width,height,labels,regions,protectedRegions});
 const prepared=plan.map(r=>{
   const bg=colorHint(sourceRgb,width,r),ink=inkAt(sourceRgb,width,r,bg);
   const length=Array.from(r.l.fa??'').length,size=Math.min((r.h-4)*.69,(r.w-8)/(Math.max(1,length)*.53));
   if(!r.l.remove&&size<Math.max(9,width*.008))throw Error('reference_zone_text_does_not_fit');
   return {r,bg,ink,size};
 });
 const layer='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">'+
  prepared.map(({r,ink,size})=>r.l.remove?'':'<svg x="'+r.x+'" y="'+r.y+'" width="'+r.w+'" height="'+r.h+'" overflow="hidden"><text x="'+r.w/2+'" y="'+(r.h/2+size*.31)+'" text-anchor="middle" direction="rtl" font-family="Vazirmatn" font-weight="700" font-size="'+size+'" fill="'+ink+'">'+html(r.l.fa)+'</text></svg>').join('')+'</svg>';
 const over=await rasterText(layer,{width,height});if(!(over instanceof Uint8Array)||over.length!==width*height*4)throw Error('reference_zone_overlay_invalid');
 const out=sourceRgb.slice();
 for(const {r,bg} of prepared){
  let painted=0, edgeInk=0;
  for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
   const off=y*width+x,i=off*3,t=off*4,a=over[t+3]/255;
   if(a>0){
    painted++;
    if(x===r.x||y===r.y||x===r.x+r.w-1||y===r.y+r.h-1)edgeInk++;
   }
   for(let c=0;c<3;c++)out[i+c]=Math.round(bg[c]*(1-a)+over[t+c]*a);
  }
  if(r.l.remove?painted>0:(!painted||edgeInk))throw Error('reference_zone_clipped_or_empty');
 }
 return {rgb:out,regions:plan.map(r=>({id:String(r.index),x:r.x,y:r.y,w:r.w,h:r.h,role:r.l.remove?'removed-promo':'localized-text',language:r.l.remove?undefined:'fa',sourceText:r.l.original,translation:r.l.remove?'':r.l.fa})),method:'bounded-flat-rgb-v1'};
}

const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
function pngGeometry(b,w,h){
 if(!(b instanceof Uint8Array)||b.length<33||b.length>3850000)return false;
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
 return d.getUint32(0)===0x89504e47&&d.getUint32(4)===0x0d0a1a0a&&d.getUint32(12)===0x49484452&&d.getUint32(16)===w&&d.getUint32(20)===h;
}
function b64bytes(b){
 let x='';
 for(let i=0;i<b.length;i+=16000)x+=String.fromCharCode(...b.subarray(i,i+16000));
 return btoa(x);
}
/** Candidate is a validated private preview asset, never a request to publish. */
export async function makeReferenceZonePackage({job,cachedBytes,ocr,labels,decode,rasterText,encodePng,verifyTextOnlyGraphic}){
 const rev=job?.source_revision,hasInput=job?.input_snapshot?.media?.length===1;
 const measurement=job?.provider_receipt?._radin_visual_measurements?.[0];
 if(!Number.isSafeInteger(rev)||!hasInput||job.output_count!==1||!sha(measurement?.sha256)||
    !(cachedBytes instanceof Uint8Array)||cachedBytes.length>4000000||await digest(cachedBytes)!==measurement.sha256||
    ocr?.sourceRevision!==rev||ocr?.sourceSha256!==measurement.sha256||ocr?.verifiedTextCoverage!==true||
    typeof decode!=='function'||typeof encodePng!=='function'||typeof verifyTextOnlyGraphic!=='function')
   throw Error('reference_zone_source_evidence_missing');
 if(!['owner-authorized','licensed','public-domain','reviewed-quotation'].includes(ocr.reuseBasis))throw Error('reference_zone_reuse_needs_review');
 const {rgb,width,height}=await decode(cachedBytes);
 if(width!==measurement.width||height!==measurement.height)throw Error('reference_zone_source_changed');
 const output=await renderReferenceTextZones({sourceRgb:rgb,width,height,labels,regions:ocr.regions,protectedRegions:ocr.protectedRegions,rasterText});
 const proof=verifyTextOnlyGraphic({sourceRgb:rgb,localizedRgb:output.rgb,width,height,regions:output.regions,protectedRegions:ocr.protectedRegions,expectedTextIds:labels.map((_,i)=>String(i+1))});
 if(proof?.method!=='text-only-pixels-v1'||proof.outsideChanged!==0||proof.translatedRegions<1)throw Error('reference_zone_pixel_proof_failed');
 const png=await encodePng(output.rgb,width,height);
 if(!pngGeometry(png,width,height))throw Error('reference_zone_png_failed');
 const minTextNativePx=Math.floor(Math.min(...output.regions.filter(r=>r.role==='localized-text').map(r=>Math.min((r.h-4)*.69,(r.w-8)/(Math.max(1,Array.from(r.translation).length)*.53)))));
 return {approved:true,sourceRevision:rev,assets:[{sourceRevision:rev,reviewed:true,sources:[{index:1,sourceSha256:measurement.sha256}],assetSha256:await digest(png),width,height,png:'data:image/png;base64,'+b64bytes(png),reuseBasis:ocr.reuseBasis,variant:'original-graphic-localized',proof,minTextNativePx}]};
}
