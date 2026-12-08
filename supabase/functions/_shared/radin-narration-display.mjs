import { availableNarrationServices } from './radin-narration-consent.mjs';
const CLIP=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const FA=new Intl.NumberFormat('fa-IR');
const slot=n=>Number.isSafeInteger(n)&&n>=1&&n<=20;
const title=(p,v)=>'نریشن فارسی · گزینهٔ '+FA.format(p)+' · صدای '+FA.format(v);
const cleanPreview=clip=>clip?.approved===true&&typeof clip.id==='string'&&CLIP.test(clip.id)&&
 clip.locale==='fa-IR'&&Number.isFinite(clip.seconds)&&clip.seconds>=2&&clip.seconds<=12;
function bound(registry){
 const rows=[];
 for(const p of availableNarrationServices(registry)){
   const s=registry[p.id];if(!slot(s.publicSlot))continue;
   for(const v of p.voices){
     if(!Object.hasOwn(s.publicVoices??{},v.id))continue;
     const m=s.publicVoices[v.id];
     if(!m||!slot(m.slot)||!cleanPreview(m.preview))continue;
     rows.push({serviceSlot:s.publicSlot,voiceSlot:m.slot,provider:p.id,voice:v.id,previewId:m.preview.id});
   }
 }
 const unique=rows.filter((r,_,a)=>a.filter(b=>r.serviceSlot===b.serviceSlot&&r.voiceSlot===b.voiceSlot).length===1);
 return unique.sort((a,b)=>a.serviceSlot-b.serviceSlot||a.voiceSlot-b.voiceSlot);
}
export function narrationDisplayChoices(registry){
 return bound(registry).map(({serviceSlot,voiceSlot})=>({serviceSlot,voiceSlot,label:title(serviceSlot,voiceSlot),previewLabel:'شنیدن نمونهٔ رایگان'}));
}
export function resolveNarrationDisplayChoice(registry,{serviceSlot,voiceSlot}){
 // Internal only: map the selected buttons back to the exact provider and voice.
 const pick=bound(registry).find(r=>r.serviceSlot===serviceSlot&&r.voiceSlot===voiceSlot);
 if(!pick)throw Error('narration_voice_unavailable');
 return Object.freeze(pick);
}
export async function playApprovedVoiceSample(registry,slots,{readApprovedSample,sendPrivate,actor}){
 if(typeof actor!=='string'||!/^[1-9][0-9]{0,15}$/.test(actor))throw Error('narration_private_chat_required');
 const row=resolveNarrationDisplayChoice(registry,slots);
 // This hook reads a pre-approved asset from bot storage; never call TTS here.
 const audio=await readApprovedSample(row.previewId);
 if(!cleanPreview(audio)||audio.id!==row.previewId||typeof audio.telegramFileId!=='string'||
    !/^[a-zA-Z0-9_-]{10,250}$/.test(audio.telegramFileId))throw Error('narration_sample_unavailable');
 return sendPrivate({chatId:actor,fileId:audio.telegramFileId,caption:title(row.serviceSlot,row.voiceSlot)+'\nنمونهٔ رایگان'});
}
export function narrationPublicQuote(registry,slots,q){
 const pick=resolveNarrationDisplayChoice(registry,slots);
 if(q?.provider!==pick.provider||q?.voice!==pick.voice||!Number.isSafeInteger(q.maxToman)||q.maxToman<0)
   throw Error('narration_quote_mismatch');
 return title(pick.serviceSlot,pick.voiceSlot)+'\nسقف هزینه: '+FA.format(q.maxToman)+' تومان\nتا تأیید شما، تولید شروع نمی‌شود.';
}
