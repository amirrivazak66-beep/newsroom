// Wire the production translation equivalences and no-cost recovery gate.
export const translationMeasureCode="// Canonicalize paired presentation variants, never standalone numeric claims.\nfunction translationMeasureInputs(source,translation) {\n  let a=digitKey(source).normalize(\"NFKC\"), b=digitKey(translation).normalize(\"NFKC\");\n  const srcGame=/\\bGTA\\s+VI\\b/giu;\n  const faGame=/(?:\\bGTA|جی[‌ ]?تی[‌ ]?ای)[‌ ]+6(?![\\p{L}\\d.,٫٬])/giu;\n  const count=(s,re)=>Array.from(s.matchAll(re)).length;\n  if(count(a,srcGame)>0&&count(a,srcGame)===count(b,faGame)) a=a.replace(srcGame,\"GTA 6\");\n  const srcFirstDay=/\\bday\\s+1(?![\\p{L}\\d.,٫٬])/giu;\n  const faFirstDay=/روز[‌ ]+اول(?![\\p{L}\\d])/gu;\n  if(count(a,srcFirstDay)>0&&count(a,srcFirstDay)===count(b,faFirstDay)) b=b.replace(faFirstDay,\"روز 1\");\n  return [a,b];\n}\nfunction sameMeasures(source,translation){\n  const [sourceNumbers,translatedNumbers]=translationMeasureInputs(source,translation);\n  const first=calendarTokens(sourceNumbers),second=calendarTokens(translatedNumbers);";
export function wireTranslationMeasureRecovery(bundle){
 const pairs=[
 ["function sameMeasures(source,translation){\n  const first=calendarTokens(source),second=calendarTokens(translation);", translationMeasureCode],
 ["\"poster_translation_slide_alignment\", \"poster_translation_unit_changed\"].includes(job.error_code)","\"poster_translation_slide_alignment\", \"poster_translation_unit_changed\", \"poster_translation_numbers_changed\"].includes(job.error_code)"]
 ];
 for(const [before,after] of pairs){
  if(bundle.split(before).length!==2)throw Error("translation_measure_anchor_changed");
  bundle=bundle.replace(before,after);
 }
 return bundle;
}
