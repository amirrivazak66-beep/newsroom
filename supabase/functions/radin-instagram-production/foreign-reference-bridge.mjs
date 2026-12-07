import {foreignLayoutIntent,renderForeignReferencePackage} from './foreign-reference-default.mjs';
import {FAN_REFERENCE_LOGO} from './reference-fan-logo.mjs';
import {normalizeNativeCaption,RADIN_REPRODUCTION_SIGNATURE} from './native-reproduction.mjs';
export const FOREIGN_PREVIEW_VERSION="radin-foreign-reference-v1";
function foreignTopic(copy,job){
 const h=String(job.input_snapshot?.category??copy.posters?.[0]?.kicker??"");
 for(const [re,t] of [[/اقتصاد|سهام|مالی|بورس|business|financ/iu,"economy"],[/سیاست|politic/iu,"politics"],[/ورزش|sport/iu,"sports"],[/جامعه|اجتماع|society/iu,"society"],[/درمان|سلامت|پزشکی|health/iu,"health"],[/فرهنگ|هنر|cultur/iu,"culture"],[/فناوری|علم|science/iu,"science"]])if(re.test(h))return t;
 return "general";
}
export function defaultForeignIntent(copy,job,approvedSourceName){
 return foreignLayoutIntent({sourceRevision:job.source_revision,slides:copy.slides,captionLanguage:copy.source_caption_language,
    topic:foreignTopic(copy,job),sourceName:job.input_snapshot?.source_name,sourceNameFa:approvedSourceName});
}
export async function confirmSavedForeignAssets(job){
 const assets=job?.provider_receipt?.foreign_layout_package?.assets;
 if(!Array.isArray(assets)||assets.length<1||assets.length>10||assets.reduce((n,a)=>n+(a?.png?.length??0),0)>12000000)throw Error("foreign_graphic_asset_mismatch");
 for(const a of assets){
  if(typeof a.png!=="string"||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/u.test(a.png)||!/^[a-f0-9]{64}$/u.test(a.assetSha256??""))throw Error("foreign_graphic_asset_mismatch");
  const bytes=Uint8Array.from(atob(a.png.split(",")[1]),x=>x.charCodeAt(0));
  if(bytes.length<33)throw Error("foreign_graphic_asset_mismatch");
  const d=new DataView(bytes.buffer);
  if(d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a||d.getUint32(16)!==a.width||d.getUint32(20)!==a.height)throw Error("foreign_graphic_asset_mismatch");
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
  if(hash!==a.assetSha256)throw Error("foreign_graphic_asset_mismatch");
 }
}
export function captionForForeign(job){
 if(!job.provider_receipt?.foreign_layout_package)return normalizeNativeCaption(job.copy.caption);
 const intent=defaultForeignIntent(job.copy,job,job.provider_receipt.foreign_layout_package.sourceNameFa),raw=String(job.copy.caption??"").trim();
 const clean=raw.endsWith(RADIN_REPRODUCTION_SIGNATURE)?raw.slice(0,-RADIN_REPRODUCTION_SIGNATURE.length).trim():raw;
 return normalizeNativeCaption([clean,...[intent.sourceLine,intent.verificationNote].filter(t=>t&&!clean.includes(t))].join("\n\n"));
}
export function renderSavedForeign(job,{profile="telegram"}={}){
 const saved=job?.provider_receipt?.foreign_layout_package;
 if(!saved)return null;
 if(saved.approved!==true||saved.sourceRevision!==job.source_revision||job.output_count!==1)throw Error("foreign_graphic_asset_mismatch");
 const copy=job.copy,intent=defaultForeignIntent(copy,job,saved.sourceNameFa),meta=job.provider_receipt._radin_visual_measurements;
 if(!Array.isArray(meta)||meta.length!==copy.slides.length)throw Error("foreign_graphic_coverage_missing");
 const out=renderForeignReferencePackage({intent,assets:saved.assets,sourceDigests:meta.map(m=>m.sha256),
   title:saved.title??copy.posters?.[0]?.headline,summary:saved.summary??copy.posters?.[0]?.summary,
   brand:{verifiedOfficial:true,logo:FAN_REFERENCE_LOGO,channel:"@RadinNews",site:"khabarradin.ir"}});
 return {...out[profile],version:FOREIGN_PREVIEW_VERSION};
}

