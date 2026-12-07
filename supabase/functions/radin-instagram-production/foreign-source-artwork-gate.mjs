/** A generic template may not replace a foreign reference, regardless of subject or visual family. */
export function requiresForeignSourceArtwork(job){
 const slides=job?.copy?.slides;
 if(!Array.isArray(slides)||slides.length<1||slides.length>10)return false;
 return slides.some(s=>s?.source_language==="other"||s?.source_language==="mixed");
}
