const RATE=24000;
const MAX_CLIP=180;
const MAX_BLOCK_SEC=18;
const MAX_BLOCK_CHARS=480;
const MAX_PLAN_CHARS=4800;
const MAX_BLOCKS=40;
const MAX_WAV=2*1024*1024;
const VOICES=new Set(['fa-IR-DilaraNeural','fa-IR-FaridNeural']);
export const NARRATION_VERSION='radin-narration-pilot-v1';
const count=s=>Array.from(s).length;
const escapeXml=s=>s.replace(/[<>&"']/g,ch=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[ch]));
const persian=/[\u0621-\u063a\u0641-\u064a\u067e\u0686\u0698\u06a9\u06af\u06cc]/u;
const err=code=>new Error(code);
const clean=s=>{
 if(typeof s!=='string'||/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/u.test(s))throw err('narration_text_invalid');
 const v=s.replace(/\\n|\s+/gu,' ').trim();
 if(!v||!persian.test(v)||count(v)>MAX_BLOCK_CHARS)throw err('narration_text_invalid');
 return v;
};
/** Uses only the final reviewed Persian subtitle strings, in their original order.
 *  Close cues are grouped so narrated words do not stop at visual line breaks.
 *  A real silence remains a real silence.
 */
export function planPersianNarration({segments,lines,duration,voice='fa-IR-DilaraNeural'}){
 if(!VOICES.has(voice)||!Number.isFinite(duration)||duration<=0||duration>MAX_CLIP||
    !Array.isArray(segments)||!Array.isArray(lines)||segments.length!==lines.length||!lines.length||lines.length>160)
   throw err('narration_source_invalid');
 const blocks=[];
 let prev=0;
 for(let i=0;i<lines.length;i++){
   const cue=segments[i],text=clean(lines[i]),start=Math.round(cue?.start*1000),end=Math.round(cue?.end*1000);
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start+25<prev||end<=start||end>Math.round(duration*1000)||end-start>MAX_BLOCK_SEC*1000)
     throw err('narration_timing_needs_review');
   const last=blocks.at(-1), candidate=last?last.text+' '+text:text;
   if(last&&start-last.endMs<=550&&end-last.startMs<=MAX_BLOCK_SEC*1000&&count(candidate)<=MAX_BLOCK_CHARS){
     last.text=candidate;last.endMs=end;
   } else blocks.push({startMs:start,endMs:end,text});
   prev=end;
 }
 // If two existing subtitles overlap slightly, keep the next actual video timestamp.
 for(let i=0;i<blocks.length-1;i++)if(blocks[i].endMs>blocks[i+1].startMs)blocks[i].endMs=blocks[i+1].startMs;
 if(blocks.some(b=>b.endMs-b.startMs<140))throw err('narration_timing_needs_review');
 const characters=blocks.reduce((n,b)=>n+count(b.text),0);
 if(blocks.length>MAX_BLOCKS||characters>MAX_PLAN_CHARS)throw err('narration_limits_need_review');
 return Object.freeze({version:NARRATION_VERSION,voice,durationMs:Math.round(duration*1000),characters,blocks:Object.freeze(blocks.map(Object.freeze))});
}
export async function narrationPlanHash(plan,revision){
 if(!Number.isInteger(revision)||revision<0)throw err('narration_revision_invalid');
 const input=new TextEncoder().encode(JSON.stringify({revision,version:plan.version,voice:plan.voice,durationMs:plan.durationMs,blocks:plan.blocks}));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',input)),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function verifyNarrationConsent(plan,revision,consent){
 if(consent?.confirmed!==true||consent.voice!==plan.voice||!Number.isInteger(consent.maxCharacters)||
    consent.maxCharacters<plan.characters||consent.planHash!==await narrationPlanHash(plan,revision))
   throw err('narration_consent_required');
}
function readPcm(wav){
 if(!(wav instanceof Uint8Array)||wav.length<44||wav.length>MAX_WAV)throw err('narration_wav_invalid');
 const view=new DataView(wav.buffer,wav.byteOffset,wav.byteLength);
 const str=(i,n)=>String.fromCharCode(...wav.subarray(i,i+n));
 if(str(0,4)!=='RIFF'||str(8,4)!=='WAVE'||view.getUint32(4,true)!==wav.length-8)throw err('narration_wav_invalid');
 let fmt=false, pcm;
 for(let i=12;i+8<=wav.length;){
   const type=str(i,4),n=view.getUint32(i+4,true),a=i+8,stop=a+n;
   if(stop>wav.length)throw err('narration_wav_invalid');
   if(type==='fmt '){
     if(n<16||view.getUint16(a,true)!==1||view.getUint16(a+2,true)!==1||view.getUint32(a+4,true)!==RATE||
        view.getUint32(a+8,true)!==RATE*2||view.getUint16(a+12,true)!==2||view.getUint16(a+14,true)!==16)throw err('narration_wav_format');
     fmt=true;
   }
   if(type==='data'){if(pcm||n<2||n%2)throw err('narration_wav_invalid');pcm=wav.subarray(a,stop);}
   i=stop+(n%2);
 }
 if(!fmt||!pcm)throw err('narration_wav_invalid');
 // Check that an empty/silent provider response cannot replace the original voice.
 let voicedSamples=0;const audio=new DataView(pcm.buffer,pcm.byteOffset,pcm.byteLength);
 for(let i=0;i<pcm.length;i+=2)if(Math.abs(audio.getInt16(i,true))>250)voicedSamples++;
 if(voicedSamples<240)throw err('narration_silent');
 return pcm;
}
function header(pcmBytes){
 const b=new Uint8Array(44),v=new DataView(b.buffer),str=(i,s)=>b.set(new TextEncoder().encode(s),i);
 str(0,'RIFF');v.setUint32(4,36+pcmBytes,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);
 v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,RATE,true);v.setUint32(28,RATE*2,true);
 v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,pcmBytes,true);
 return b;
}
/** Use one PCM track for the complete video. Never trim spoken words to fit.
 * Caller gives persisted block assets; this step is deterministic and free.
 */
export function composeTimedNarrationWav(plan,clips){
 if(!plan?.blocks||!Array.isArray(clips)||clips.length!==plan.blocks.length||plan.durationMs>MAX_CLIP*1000)
   throw err('narration_clips_invalid');
 const samples=Math.round(plan.durationMs*RATE/1000), out=new Uint8Array(44+samples*2);
 out.set(header(samples*2));
 plan.blocks.forEach((b,i)=>{
   const pcm=readPcm(clips[i]);
   const start=Math.round(b.startMs*RATE/1000),limit=Math.round(b.endMs*RATE/1000);
   if(start<0||limit>samples||limit<=start||pcm.length>2*(limit-start))throw err('narration_fit_needs_review');
   out.set(pcm,44+2*start);
 });
 return out;
}
/** No network call without a pre-persisted reservation for this exact text/revision.
 * This adapter deliberately does not own job state or implement retries.
 */
export async function synthesizeApprovedPersianBlock({plan,revision,consent,index,claim,region,key,fetcher=fetch}){
 await verifyNarrationConsent(plan,revision,consent);
 const b=plan.blocks[index];
 if(!Number.isSafeInteger(index)||!b||claim?.state!=='reserved'||claim.index!==index||claim.planHash!==consent.planHash)
   throw err('narration_budget_reservation_required');
 if(!/^[a-z][a-z0-9]{2,30}$/.test(region||'')||typeof key!=='string'||!key)throw err('narration_provider_not_configured');
 const rate=Math.min(22,Math.max(0,Math.round((count(b.text)/((b.endMs-b.startMs)/1000)/15-1)*100)));
 const body='<speak version="1.0" xml:lang="fa-IR"><voice name="'+plan.voice+'"><prosody rate="+'+rate+'%">'+escapeXml(b.text)+'</prosody></voice></speak>';
 let response;
 try{response=await fetcher('https://'+region+'.tts.speech.microsoft.com/cognitiveservices/v1',{
    method:'POST',redirect:'error',headers:{'Ocp-Apim-Subscription-Key':key,'Content-Type':'application/ssml+xml','X-Microsoft-OutputFormat':'riff-24khz-16bit-mono-pcm','User-Agent':'Radin-Newsroom'},body,signal:AbortSignal.timeout(20000)
 });}catch{throw err('narration_provider_unknown_no_retry');}
 if(!response.ok)throw err(response.status===429?'narration_provider_quota':response.status>=500?'narration_provider_unknown_no_retry':'narration_provider_rejected');
 const input=response.body?.getReader();
 if(!input)throw err('narration_wav_invalid');
 let n=0;
 const parts=[];
 try{
   for(;;){
     const x=await input.read();if(x.done)break;
     n+=x.value.length;if(n>MAX_WAV){await input.cancel();throw err('narration_wav_invalid');}
     parts.push(x.value);
   }
 }catch(e){if(e?.message==='narration_wav_invalid')throw e;throw err('narration_provider_unknown_no_retry');}
 const out=new Uint8Array(n);let off=0;for(const c of parts){out.set(c,off);off+=c.length;}
 readPcm(out);
 return out;
}
