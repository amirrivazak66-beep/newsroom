export const ASYNC_STATES=["studio_async_queued","studio_async_waiting","studio_async_dispatching"];
export const STUDIO_ASYNC_LEASE_MS=360000;
const ATTEMPTS=5, DELAY=STUDIO_ASYNC_LEASE_MS, BUSY=55000;

// Storage output is the worker's durable commit. Delivery has a separate durable receipt/lock.
export async function driveStudioAsync({row,now=Date.now(),ready,readManifest,cas,hasSynthesis,sendOnce,dispatch}){
 const old=row.details||{};
 if(!ASYNC_STATES.includes(old.state)||!Number.isInteger(old.attempts??0)||old.attempts<0||old.attempts>ATTEMPTS)return "not_queued";
 if(await ready())return await sendOnce();
 if(Number(old.not_before||0)>now)return "waiting";
 if(!await hasSynthesis())return (await cas(old,{state:"studio_async_no_synthesis_receipt"}))?"no_synthesis":"changed";
 const source=await readManifest();
 if(!source){
  if(!old.expires_at||now<old.expires_at)return "waiting_for_audio";
  return (await cas(old,{state:"studio_async_audio_missing"}))?"missing_audio":"changed";
 }
 const n=Number(old.attempts||0);
 if(n>=ATTEMPTS)return (await cas(old,{state:"studio_async_render_exhausted"}))?"exhausted":"changed";
 // Acquire before posting. The same binary can be re-rendered safely if acknowledgment is lost;
 // storage will not overwrite a completed artifact, and no new synthesis is ever called here.
 const next={state:"studio_async_dispatching",attempts:n+1,not_before:now+DELAY};
 const locked=await cas(old,next);
 if(!locked)return "changed";
 let code;
 try{code=await dispatch(source);}catch{code=0;}
 if(code===400||code===401||code===403||code===422){
  await cas(locked,{state:"studio_async_render_rejected",worker_code:code});return "rejected";
 }
 if(code===429||code===503)await cas(locked,{state:"studio_async_waiting",not_before:now+BUSY});
 else await cas(locked,{state:"studio_async_waiting"});
 return "dispatched";
}

export async function parseCachedStudioManifest(file){
 let m;
 try{m=JSON.parse(await file.text());}catch{throw Error("studio_audio_manifest");}
 if(!Number.isInteger(m?.parts)||m.parts<1||m.parts>6||!Array.isArray(m.cues)||m.cues.length<1||m.cues.length>70||
   (m.alignmentMode!==undefined&&!['line-v0','speech-unit-v1'].includes(m.alignmentMode)))throw Error("studio_audio_manifest");
 return m;
}
