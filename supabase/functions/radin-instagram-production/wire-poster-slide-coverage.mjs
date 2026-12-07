const helper="function restoreVerifiedPromoSlots(decoded,receipt,job){\n const repairs=receipt?._radin_reviewed_promo_slots;\n if(!Array.isArray(decoded?.slides)||!Array.isArray(repairs)||!repairs.length)return decoded;\n const media=job.input_snapshot?.media, measures=receipt._radin_visual_measurements;\n if(!Array.isArray(media)||!Array.isArray(measures)||decoded.slides.length>=media.length)return decoded;\n const map=new Map();\n for(const row of decoded.slides){\n  if(!Number.isInteger(row?.index)||row.index<1||row.index>media.length||map.has(row.index))return decoded;\n  map.set(row.index,row);\n }\n for(const fix of repairs){\n  const n=fix?.index, image=media[n-1], proof=measures[n-1];\n  if(!Number.isInteger(n)||n<1||n>media.length||map.has(n)||fix.kind!==\"promotion_only\"||\n   fix.source_revision!==job.source_revision||!/^[a-f0-9]{64}$/u.test(fix.sha256??\"\")||\n   image?.type!==\"photo\"||!proof?.mediaKey||proof.mediaKey!==image.storage_path||proof.sha256!==fix.sha256||\n   typeof fix.transcription!==\"string\"||fix.transcription.length<8||fix.transcription.length>600)continue;\n  map.set(n,{index:n,text:fix.transcription,unreadable:false,source_language:\"fa\",text_fa:\"\",visual_kind:\"text\",promotion_only:true});\n }\n if(map.size!==media.length)return decoded;\n return {...decoded,slides:Array.from({length:media.length},(_,i)=>map.get(i+1))};\n}\n",old="function posterCopyFromReceipt(receipt, job) {",cap="  const decoded = withoutPromoCopy(JSON.parse(text));",oldGuard="  if (!value || !Array.isArray(value.slides) || value.slides.length !== count || !Array.isArray(value.posters) || value.posters.length !== job.output_count || typeof value.caption !== \"string\" || value.caption.length < 12 || value.caption.length > 3500) throw Error(\"poster_copy_invalid\");";
export function wirePosterSlideCoverage(s){
function one(a,b){if(s.split(a).length!==2)throw Error(a.slice(0,120));s=s.replace(a,b);}
one(old,helper+old);one(cap,`  const decoded = withoutPromoCopy(restoreVerifiedPromoSlots(JSON.parse(text),receipt,job));`);
one(oldGuard,`  if (Array.isArray(value?.slides)&&value.slides.length!==count) throw Error("poster_slide_coverage_incomplete");\n`+oldGuard.replace(" || value.slides.length !== count",""));
one(`!["poster_copy_invalid", "poster_copy_too_long"`,`!["poster_copy_invalid", "poster_slide_coverage_incomplete", "poster_copy_too_long"`);
one(`Keep original transcription as evidence. In output text,`,`Keep original transcription as evidence. Return exactly one indexed extraction record for every input image in its original order, including a standalone ad slide: transcribe the ad in source evidence but exclude it from the editorial text and graphic. Never omit an array entry because it is promotional. In output text,`);
return s;
}
export function wirePosterCoverageWebhook(s){const anchor="    poster_translation_slide_alignment:'سطرهای ترجمه";if(s.split(anchor).length!==2)throw Error("web anchor changed");return s.replace(anchor,"    poster_slide_coverage_incomplete:'تعداد اسلایدهای خوانده‌شده با آلبوم یکی نیست. متن موجود ذخیره شده است؛ خواندن پولی تکرار نمی‌شود.',\n"+anchor);}
export function restoreVerifiedPromoSlots(decoded,receipt,job){
 const repairs=receipt?._radin_reviewed_promo_slots;
 if(!Array.isArray(decoded?.slides)||!Array.isArray(repairs)||!repairs.length)return decoded;
 const media=job.input_snapshot?.media, measures=receipt._radin_visual_measurements;
 if(!Array.isArray(media)||!Array.isArray(measures)||decoded.slides.length>=media.length)return decoded;
 const map=new Map();
 for(const row of decoded.slides){
  if(!Number.isInteger(row?.index)||row.index<1||row.index>media.length||map.has(row.index))return decoded;
  map.set(row.index,row);
 }
 for(const fix of repairs){
  const n=fix?.index, image=media[n-1], proof=measures[n-1];
  if(!Number.isInteger(n)||n<1||n>media.length||map.has(n)||fix.kind!=="promotion_only"||
   fix.source_revision!==job.source_revision||!/^[a-f0-9]{64}$/u.test(fix.sha256??"")||
   image?.type!=="photo"||!proof?.mediaKey||proof.mediaKey!==image.storage_path||proof.sha256!==fix.sha256||
   typeof fix.transcription!=="string"||fix.transcription.length<8||fix.transcription.length>600)continue;
  map.set(n,{index:n,text:fix.transcription,unreadable:false,source_language:"fa",text_fa:"",visual_kind:"text",promotion_only:true});
 }
 if(map.size!==media.length)return decoded;
 return {...decoded,slides:Array.from({length:media.length},(_,i)=>map.get(i+1))};
}
