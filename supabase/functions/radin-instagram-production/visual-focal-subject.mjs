// A concept has a focal subject only when the source/evidence names the subject.
// A candidate vision observation never certifies identity or photographic rights.
const ASPECTS=Object.freeze({
 telegram:{width:1080,height:1350,minFace:190,safe:{x:44,y:48,w:992,h:1240}},
 story:{width:1080,height:1920,minFace:240,safe:{x:40,y:180,w:1000,h:1545}}
});
const kind=new Set(["person","character","place","object","institution"]);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/u.test(x);
const text=x=>String(x??"").normalize("NFKC").replace(/[يى]/gu,"ی").replace(/ك/gu,"ک").replace(/[\p{M}\p{P}\u200c\u200d\s]+/gu,"").toLowerCase();
const includes=(a,b)=>{const x=text(b);return x.length>=3&&text(a).includes(x);};
const box=x=>x&&[x.x,x.y,x.w,x.h].every(Number.isFinite)&&x.x>=0&&x.y>=0&&x.w>0&&x.h>0;
const inside=(a,b)=>box(a)&&box(b)&&a.x>=b.x&&a.y>=b.y&&a.x+a.w<=b.x+b.w&&a.y+a.h<=b.y+b.h;
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
export function bindEditorialSubject({proof,source}){
 if(!proof||proof.required!==true)return null;
 if(!kind.has(proof.kind)||proof.reviewed!==true||!sha(proof.mediaSha256)||proof.mediaSha256!==source?.mediaSha256||proof.sourceRevision!==source?.sourceRevision||
   typeof proof.localizedName!=="string"||proof.localizedName.length<3||proof.localizedName.length>55||!Array.isArray(proof.evidenceNames)||!proof.evidenceNames.length||
   !proof.evidenceNames.some(v=>typeof v==="string"&&v.length<=80&&includes(source.sourceText,v)))throw Error("focal_subject_needs_source_review");
 if(proof.kind==="person"||proof.kind==="character"){
  if(!sha(proof.assetSha256)||!["source-reviewed","licensed","public-domain"].includes(proof.assetRights)||typeof proof.assetCredit!=="string"||!proof.assetCredit.trim())throw Error("focal_subject_asset_needs_review");
 }
 return {kind:proof.kind,localizedName:proof.localizedName,requireVisual:true,sourceRevision:proof.sourceRevision,mediaSha256:proof.mediaSha256,
   ...(proof.assetSha256?{assetSha256:proof.assetSha256,assetCredit:proof.assetCredit}:{})};
}
// A reviewed concept stays the center of the content and the actual rendered composition.
export function checkEditorialSubjectOutput({subject,headline,caption,profiles}){
 if(!subject)return {state:"not_subject_driven"};
 if(!includes(headline,subject.localizedName))throw Error("focal_subject_missing_from_headline");
 if(!includes(caption,subject.localizedName))throw Error("focal_subject_missing_from_caption");
 for(const [name,layout] of Object.entries(ASPECTS)){
  const p=profiles?.[name];
  if(!p||p.width!==layout.width||p.height!==layout.height||p.verified!==true||p.sourceRevision!==subject.sourceRevision||p.subjectMediaSha256!==subject.mediaSha256)throw Error("focal_subject_profile_invalid");
  if(!inside(p.subjectBox,layout.safe)||!Array.isArray(p.dataLabelBoxes)||!Array.isArray(p.brandBoxes)||[...p.dataLabelBoxes,...p.brandBoxes].some(x=>!inside(x,layout.safe)))throw Error("focal_subject_geometry_invalid");
  if(subject.assetSha256&&(p.assetSha256!==subject.assetSha256||p.subjectBox.w<layout.minFace||p.subjectBox.h<layout.minFace))throw Error("focal_subject_missing_or_too_small");
  if([...p.dataLabelBoxes,...p.brandBoxes].some(b=>overlap(p.subjectBox,b)>0))throw Error("focal_subject_covers_data_or_brand");
 }
 return {state:"eligible_for_private_preview"};
}
