const forbidden=/[{}\\<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
const mib=1024*1024;
const length=s=>Array.from(s).length;
export function getStudioDraft(job,item) {
  const err=(s)=>{throw Error(s);};
  if(job?.state!=="review"||job.style_revision!==job.rendered_style_revision||
     !item||item.published||item.scheduled_at||item.publication_state!=="idle"||
     item.review_status==="rejected"||item.editorial_revision!==job.source_revision||
     String(item.telegram_chat_id)!==String(job.actor_id))err("studio_stale_or_unreviewed");
  if(!(Number(job.duration)>=1&&Number(job.duration)<=60))err("studio_duration");
  const prefix=job.source_kind==="telegram"?"tg/":"ig/";
  if(typeof job.source_path!=="string"||!job.source_path.startsWith(prefix+job.actor_id+"/")||
     forbidden.test(job.source_path)||job.source_path.includes("..")||!job.source_path.endsWith(".mp4"))
    err("studio_source");
  const input=job.subtitle_edits?.lines||job.translation?.lines_fa;
  if(!Array.isArray(input)||!input.length||input.length>70||
     input.some(line=>typeof line!=="string"||!line.trim()||forbidden.test(line)))err("studio_lines");
  const lines=input.map(x=>x.trim().replace(/\s+/gu," "));
  const text=lines.join("\n");
  if(length(text)>1000||lines.some(x=>x.split(" ").some(w=>length(w)>18)))err("studio_text_too_long");
  if(!lines.some(x=>/[آ-ی]/u.test(x)))err("studio_not_persian");
  return {lines,text,characters:length(text),revision:job.source_revision,style:job.style_revision};
}
export function toStudioWordGroups(cues) {
  const result=[]; let last=0;
  if(!Array.isArray(cues)||!cues.length)throw Error("studio_missing_timing");
  for(const cue of cues){
    let group=[];
    if(!Array.isArray(cue.words)||!cue.words.length)throw Error("studio_missing_timing");
    for(const word of cue.words){
      const text=word.text.replace(/\.(?=$)/u,"");
      const a=word.startMs,b=word.endMs;
      if(!text||forbidden.test(text)||/\s/u.test(text)||length(text)>18||!Number.isInteger(a)||!Number.isInteger(b)||
         a<last||b-a<20||b>90000)throw Error("studio_timing");
      if(group.length===2||group.reduce((n,w)=>n+length(w[0]),0)+length(text)>24){
        result.push(group);group=[];
      }
      group.push([text,a,b]);last=b;
    }
    if(group.length)result.push(group);
  }
  if(result.length>100)throw Error("studio_timing");
  return result;
}
export function studioPacket(video,audio,groups,topic="general") {
  if(!(video instanceof Uint8Array)||!(audio instanceof Uint8Array)||video.length<32||video.length>20*mib||
     audio.length<1000||audio.length>2*mib||String.fromCharCode(...video.subarray(4,8))!=="ftyp")
    throw Error("studio_media");
  const meta=new TextEncoder().encode(JSON.stringify({groups,topic}));
  if(meta.length>48*1024)throw Error("studio_metadata");
  const header=new Uint8Array(8), dv=new DataView(header.buffer);
  dv.setUint32(0,meta.length);dv.setUint32(4,audio.length);
  return new Blob([header,meta,audio,video],{type:"application/octet-stream"});
}
