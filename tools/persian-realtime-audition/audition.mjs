// Offline helpers: they do not call a provider or authorize a paid job.
const model="gpt-realtime-2.1-mini", voice="cedar", cap=512, rate=24000;
const text="این یک نمونه از دوبلهٔ فارسی خبر رادین است. خبر را شمرده و روشن می‌خوانیم.";
const session={type:"session.update",session:{type:"realtime",model,output_modalities:["audio"],
max_output_tokens:cap,tools:[],instructions:"Read the supplied Persian text verbatim as a calm Iranian newsreader. Use natural speed and a short pause. No additions.",
audio:{input:{turn_detection:null},output:{voice,format:{type:"audio/pcm",rate},speed:1}}}};
const request={type:"response.create",response:{conversation:"none",output_modalities:["audio"],
max_output_tokens:cap,input:[{type:"message",role:"user",content:[{type:"input_text",text}]}]}};
const norm=s=>s.normalize("NFKC").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/[\p{P}\p{M}\p{Z}\s\u200c]/gu,"");
function listen(decode=globalThis.atob){
  let id=null, end=false, said, size=0, complete=false;
  const parts=[], events=new Set();
  return event=>{
    if(complete)return null;
    const k=event.type;
    if(k==="error")throw Error("provider_error");
    if(k==="response.created"){
      if(id || !event.response?.id)throw Error("ambiguous_response");
      id=event.response.id;return null;
    }
    if(k==="response.done"){
      complete=true;
      const r=event.response,u=r?.usage;
      if(!id||r?.id!==id||r.status!=="completed"||!end||size<rate*2||size%2||
          typeof said!=="string"||norm(said)!==norm(text))throw Error("audition_requires_review");
      if(!Number.isSafeInteger(u?.input_tokens)||u.input_tokens<0||
          !Number.isSafeInteger(u?.output_tokens)||u.output_tokens<1||u.output_tokens>cap)
        throw Error("audition_usage_unknown");
      const conservativeUSD=(u.input_tokens*.60+u.output_tokens*20)/1e6;
      if(conservativeUSD>.02)throw Error("over_estimated_ceiling");
      const wav=new Uint8Array(size+44),d=new DataView(wav.buffer);
      const put=(p,s)=>{for(const c of s)wav[p++]=c.charCodeAt(0)};
      put(0,"RIFF");d.setUint32(4,size+36,true);put(8,"WAVE");put(12,"fmt ");
      d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);
      d.setUint32(24,rate,true);d.setUint32(28,rate*2,true);
      d.setUint16(32,2,true);d.setUint16(34,16,true);put(36,"data");d.setUint32(40,size,true);
      let offset=44;for(const p of parts){wav.set(p,offset);offset+=p.length;}
      return {wav,transcript:said,seconds:size/(rate*2),conservativeUSD};
    }
    if(!["response.output_audio.delta","response.output_audio.done","response.output_audio_transcript.done"].includes(k))return null;
    if(!id||event.response_id!==id||event.output_index!==0||event.content_index!==0)
      throw Error("ambiguous_response");
    if(k==="response.output_audio.done"){end=true;return null;}
    if(k==="response.output_audio_transcript.done"){said=event.transcript;return null;}
    if(end||typeof event.delta!=="string"||event.delta.length>262144||
       !event.event_id||events.has(event.event_id)||events.size>=1024)throw Error("invalid_audio");
    const b=Uint8Array.from(decode(event.delta), c=>c.charCodeAt(0));size+=b.length;
    if(size>rate*2*26)throw Error("invalid_audio");
    events.add(event.event_id);parts.push(b);return null;
  };
}

export {model,voice,text,cap,session,request,listen};
