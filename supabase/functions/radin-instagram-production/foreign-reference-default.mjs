import {isEditorialPromoLine,isNonPublicEditorialLine} from './editorial-promo-policy.mjs';
// Default policy for non-Persian source material. A plan is never a publish action.
export const FOREIGN_LAYOUT_VERSION="radin-foreign-graphics-v1";
const languages=new Set(["fa","other","mixed","none","unknown"]);
const topics=Object.freeze({
 economy:{label:"اقتصاد",accent:"#a6192e",motif:"trend"},politics:{label:"سیاست",accent:"#5f3d82",motif:"forum"},
 society:{label:"جامعه",accent:"#146d6c",motif:"network"},sports:{label:"ورزش",accent:"#356b42",motif:"field"},
 science:{label:"علم و فناوری",accent:"#284b96",motif:"orbit"},health:{label:"سلامت",accent:"#157174",motif:"pulse"},
 culture:{label:"فرهنگ و هنر",accent:"#8a4730",motif:"frames"},general:{label:"گزارش",accent:"#405570",motif:"lines"}
});
const fa=/[\p{Script=Arabic}&&[\p{L}]]/v;
const tidy=s=>String(s??"").normalize("NFKC").replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/gu," ").trim();
const unique=x=>new Set(x).size===x.length;
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/u.test(x);
const cleanSrc=s=>{const x=tidy(s);return x.length<=90&&x?x:"نامشخص";};
const img=/^data:image\/png;base64,[A-Za-z0-9+/=]+$/u;
export function foreignLayoutIntent({sourceRevision,slides,captionLanguage,topic,sourceName,sourceNameFa,verification="unverified"}){
 if(!Number.isSafeInteger(sourceRevision)||sourceRevision<1||!Array.isArray(slides)||slides.length<1||slides.length>10||
   slides.some((s,i)=>s.index!==i+1||(s.source_language!==undefined&&!languages.has(s.source_language))))throw Error("foreign_layout_input_invalid");
 // A foreign caption alone does not convert an already-Persian graphic into a foreign graphic.
 const sourceLanguages=slides.map(s=>s.source_language??"unknown");
 const foreign=sourceLanguages.some(l=>l==="other"||l==="mixed");
 const theme=Object.hasOwn(topics,topic)?topics[topic]:topics.general;
 const source=cleanSrc(sourceName), confirmed=verification==="independently-verified";
 const localizedSource=tidy(sourceNameFa);
 const sourceLine="منبع: "+(localizedSource.length>1&&localizedSource.length<=55&&fa.test(localizedSource)&&source!=="نامشخص"?localizedSource+" ("+source+")":source);
 const verificationNote=confirmed?"":"نقل از منبع؛ مستقلاً تأیید نشده است.";
 return {version:FOREIGN_LAYOUT_VERSION,sourceRevision,mode:foreign?(slides.length===1?"visual-localization":"visual-synthesis"):"existing-editorial",
  state:foreign?"awaiting_visual_evidence":"existing_route",selection:slides.map(s=>s.index),sourceLanguages,
  readsCaptionAsForeign:captionLanguage==="other"||captionLanguage==="mixed",
  preserveSourceVisuals:foreign,posterCount:1,
  theme,sourceLine,verificationNote,autoPublish:false};
}
const B=b=>b&&[b.x,b.y,b.w,b.h].every(Number.isInteger)&&b.x>=0&&b.y>=0&&b.w>0&&b.h>0;
const contained=(a,b)=>a.x>=b.x&&a.y>=b.y&&a.x+a.w<=b.x+b.w&&a.y+a.h<=b.y+b.h;
const overlap=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
function validLocalizedEdit(r){
 if(r.role==="removed-promo")return isEditorialPromoLine(r.sourceText)&&!(r.translation??"");
 if(r.role==="removed-editorial-metadata")return isNonPublicEditorialLine(r.sourceText)&&!(r.translation??"");
 return r.role==="localized-text"&&["fa","numeric-fa"].includes(r.language)&&
   !!tidy(r.translation)&&(r.language==="fa"?fa.test(r.translation):/[۰-۹]/u.test(r.translation));
}
export function verifyTextOnlyGraphic({sourceRgb,localizedRgb,width,height,regions,protectedRegions=[],expectedTextIds}){
 if(!(sourceRgb instanceof Uint8Array)||!(localizedRgb instanceof Uint8Array)||!Number.isInteger(width)||!Number.isInteger(height)||width<20||height<20||width*height>12e6||
   sourceRgb.length!==width*height*3||localizedRgb.length!==sourceRgb.length||!Array.isArray(regions)||!Array.isArray(expectedTextIds)||!regions.length||
   regions.length>80||regions.length!==expectedTextIds.length||!unique(expectedTextIds)||!Array.isArray(protectedRegions)||protectedRegions.length>80)
  throw Error("foreign_localization_evidence_missing");
 const canvas={x:0,y:0,w:width,h:height};
 if(protectedRegions.some(b=>!B(b)||!contained(b,canvas)))throw Error("foreign_localization_zone_invalid");
 const ids=regions.map(r=>r.id);
 if(!unique(ids)||ids.some(id=>!expectedTextIds.includes(id))||regions.some((r,i)=>!B(r)||!contained(r,canvas)||
    !validLocalizedEdit(r)||
    protectedRegions.some(p=>overlap(r,p))||regions.slice(0,i).some(p=>overlap(r,p))))
   throw Error("foreign_localization_zone_invalid");
 const allowed=new Uint8Array(width*height);
 for(const r of regions)for(let y=r.y;y<r.y+r.h;y++)allowed.fill(1,y*width+r.x,y*width+r.x+r.w);
 let touched=0;
 for(let i=0,p=0;i<allowed.length;i++,p+=3){
  if(sourceRgb[p]===localizedRgb[p]&&sourceRgb[p+1]===localizedRgb[p+1]&&sourceRgb[p+2]===localizedRgb[p+2])continue;
  if(!allowed[i])throw Error("foreign_graphic_pixels_changed");
  touched++;
 }
 if(!touched||touched>width*height*.42)throw Error("foreign_localization_excessive_or_empty");
 for(const r of regions){
  let changed=false;
  for(let y=r.y;!changed&&y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
   const k=(y*width+x)*3;
   if(sourceRgb[k]!==localizedRgb[k]||sourceRgb[k+1]!==localizedRgb[k+1]||sourceRgb[k+2]!==localizedRgb[k+2]){changed=true;break;}
  }
  if(!changed)throw Error("foreign_localization_region_unmodified");
 }
 return {method:"text-only-pixels-v1",outsideChanged:0,translatedRegions:regions.filter(r=>r.role==="localized-text").length,removedRegions:regions.filter(r=>r.role!=="localized-text").length,touched};
}
const dimensions={
 telegram:{w:1080,h:1350,top:199,bottom:1120,gap:12},
 story:{w:1080,h:1920,top:325,bottom:1545,gap:20}
};
function validateAssets(intent,assets,sourceDigests){
 if(!Array.isArray(assets)||!assets.length||assets.length>10||!Array.isArray(sourceDigests)||sourceDigests.length!==intent.selection.length||sourceDigests.some(h=>!sha(h)))
  throw Error("foreign_graphic_coverage_missing");
 const selections=[];let totalPayload=0;
 for(const a of assets){
  if(a?.sourceRevision!==intent.sourceRevision||a.reviewed!==true||!Array.isArray(a.sources)||!a.sources.length||
    !sha(a.assetSha256)||!Number.isInteger(a.width)||!Number.isInteger(a.height)||a.width<30||a.height<30||a.width*a.height>12e6||!img.test(a.png??"")||a.png.length>7000000||
    a.sources.some(s=>!Number.isInteger(s.index)||s.index<1||s.index>intent.selection.length||s.sourceSha256!==sourceDigests[s.index-1]))
   throw Error("foreign_graphic_asset_mismatch");
  selections.push(...a.sources.map(s=>s.index));
  totalPayload+=a.png.length;if(totalPayload>12000000)throw Error("foreign_graphic_payload_too_large");
  if(!["owner-authorized","licensed","public-domain","reviewed-quotation"].includes(a.reuseBasis))throw Error("foreign_graphic_reuse_needs_review");
  const faRequired=a.sources.some(s=>["other","mixed"].includes(intent.sourceLanguages[s.index-1]));
  if(intent.mode==="visual-localization"){
   if(assets.length!==1||a.variant!=="original-graphic-localized"||a.proof?.method!=="text-only-pixels-v1"||
      a.proof.outsideChanged!==0||!Number.isInteger(a.proof.translatedRegions)||a.proof.translatedRegions<1)throw Error("foreign_graphic_pixel_proof_missing");
  }else if(!["approved-localized-excerpt","approved-no-text-excerpt","approved-rebuilt-visual"].includes(a.variant)||
    (faRequired&&a.variant!=="approved-no-text-excerpt"&&a.translated!==true))
    throw Error("foreign_graphic_album_evidence_missing");
  if(a.variant==="approved-no-text-excerpt"&&a.noEditorialText!==true)throw Error("foreign_graphic_album_text_unknown");
  if(a.variant!=="approved-no-text-excerpt"&&(!Number.isFinite(a.minTextNativePx)||a.minTextNativePx<10||a.minTextNativePx>a.height))throw Error("foreign_graphic_text_size_unverified");
 }
 if(selections.length!==intent.selection.length||selections.some((n,i)=>n!==intent.selection[i]))throw Error("foreign_graphic_coverage_missing");
}
const e=x=>String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
function line(s,n=36){
 const value=tidy(s);if(!value||!fa.test(value)||Array.from(value).length>n)throw Error("foreign_graphic_caption_needs_fit");return e(value);
}
function motif(theme,w,story){
 const c=theme.accent, middle=w/2, y=story?75:33;
 const path=theme.motif==="trend"?"M75 41 L148 13 209 32 278 5 355 41":theme.motif==="network"?"M80 30 L155 10 230 46 306 4 365 27":theme.motif==="orbit"?"M75 39 Q160 -22 240 39 T405 39":theme.motif==="pulse"?"M75 29 H145 L162 5 191 46 213 28 H360":theme.motif==="field"?"M75 10 H355 V47 H75 Z M215 10 V47":theme.motif==="forum"?"M80 46 H357 M130 46 V13 M219 46 V13 M305 46 V13":theme.motif==="frames"?"M85 11 H170 V47 H85 Z M238 3 H340 V38 H238 Z":"M80 13 Q200 48 350 13";
 return `<g transform="translate(0 ${y})" stroke="${c}" stroke-opacity=".55" fill="none" stroke-width="2.8"><path d="${path}"/></g><g transform="translate(${w-middle} ${y}) scale(.9)" stroke="${c}" stroke-opacity=".35" fill="none" stroke-width="2.5"><path d="${path}"/></g>`;
}
export function renderForeignReferencePackage({intent,assets,sourceDigests,title,summary,brand}){
 if(!intent||intent.version!==FOREIGN_LAYOUT_VERSION||intent.mode==="existing-editorial")throw Error("foreign_layout_not_applicable");
 if(!img.test(brand?.logo??"")||brand?.verifiedOfficial!==true||brand.channel!=="@RadinNews"||brand.site!=="khabarradin.ir")throw Error("foreign_graphic_brand_invalid");
 validateAssets(intent,assets,sourceDigests);
 const usingAlbum=intent.mode==="visual-synthesis", h1=usingAlbum?line(title,44):"", lead=usingAlbum?line(summary,88):"";
 return Object.fromEntries(Object.entries(dimensions).map(([profile,q])=>{
  const story=profile==="story";
  const cols=usingAlbum?(assets.length>6?3:2):1;
  const rows=Math.ceil(assets.length/cols), pad=story?54:43, maxW=(q.w-pad*2-(cols-1)*q.gap)/cols;
  const leadSpace=usingAlbum?109:0, maxH=(q.bottom-q.top-leadSpace-(rows-1)*q.gap)/rows, x=q.w-pad;
  const content=assets.map((a,i)=>{
   const ratio=Math.min(maxW/a.width,maxH/a.height), width=a.width*ratio,height=a.height*ratio;
   if(width<100||height<72||(a.minTextNativePx&&a.minTextNativePx*ratio<15))throw Error("foreign_graphic_text_would_be_unreadable");
   const col=i%cols,row=Math.floor(i/cols);
   return `<image data-slides="${a.sources.map(x=>x.index).join(",")}" x="${x-maxW-col*(maxW+q.gap)+(maxW-width)/2}" y="${q.top+leadSpace+row*(maxH+q.gap)+(maxH-height)/2}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet" href="${a.png}"/>`;
  }).join("");
  const fy=q.bottom+76, headerY=story?202:83;
  const credits="";
  const header=usingAlbum?`<text x="${x}" y="${q.top+45}" text-anchor="end" direction="rtl" font-size="42" font-weight="700" fill="#14253d">${h1}</text><text x="${x}" y="${q.top+84}" text-anchor="end" direction="rtl" font-size="23" fill="#435271">${lead}</text>`:"";
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${q.w}" height="${q.h}" viewBox="0 0 ${q.w} ${q.h}" font-family="Vazirmatn"><rect width="${q.w}" height="${q.h}" fill="#fcf5e8"/><rect x="22" y="22" width="1036" height="${q.h-44}" rx="27" stroke="#dacfb8" stroke-width="2" fill="#fffcf6"/>${motif(intent.theme,q.w,story)}<image x="849" y="${headerY-17}" width="160" height="117" href="${brand.logo}" preserveAspectRatio="xMidYMid meet"/><rect x="70" y="${headerY+15}" width="244" height="47" rx="22" fill="${intent.theme.accent}" fill-opacity=".12"/><text x="192" y="${headerY+46}" text-anchor="middle" direction="rtl" font-size="26" font-weight="700" fill="${intent.theme.accent}">${e(intent.theme.label)}</text>${header}${content}${credits}<path d="M66 ${fy+9} H1014" stroke="${intent.theme.accent}" stroke-opacity=".52" stroke-width="2"/><text x="540" y="${fy+43}" text-anchor="middle" direction="rtl" font-size="23" fill="#14253d">ترجمه و صفحه‌آرایی: تحریریهٔ پایگاه خبری رادین</text><rect x="70" y="${fy+62}" width="940" height="49" rx="18" fill="#14253d"/><path d="M190,${fy+86} l18 -8 -6 15 -4 -5 5 -6 -8 5Z" fill="#e0b268"/><text x="310" y="${fy+94}" text-anchor="middle" font-size="24" fill="#fffdf7">${brand.channel}</text><circle cx="663" cy="${fy+86}" r="9" stroke="#e0b268" stroke-width="1.5" fill="none"/><path d="M654 ${fy+86} H672 M663 ${fy+77} Q655 ${fy+86} 663 ${fy+95} Q671 ${fy+86} 663 ${fy+77}" stroke="#e0b268" fill="none"/><text x="810" y="${fy+94}" text-anchor="middle" font-size="24" fill="#fffdf7">${brand.site}</text>${story?`<g transform="translate(0 1690)" opacity=".55">${motif(intent.theme,q.w,false)}</g>`:""}</svg>`;
  return [profile,{svg,width:q.w,height:q.h,outputCount:1}];
 }));
}
