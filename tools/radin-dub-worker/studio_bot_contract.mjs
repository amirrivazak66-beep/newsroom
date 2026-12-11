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
export function toStudioNarration(cues,sourceSegments,videoDuration) {
  const result=[],speech=[]; let last=0,lastSourceEnd=0,lastAudioEnd=0;
  if(!Array.isArray(cues)||!cues.length||!Array.isArray(sourceSegments)||
     sourceSegments.length!==cues.length||!Number.isFinite(videoDuration)||videoDuration<1||videoDuration>60)
    throw Error("studio_missing_source_timing");
  for(let index=0;index<cues.length;index++){
    const cue=cues[index],segment=sourceSegments[index];
    const audioStart=cue?.startMs,audioEnd=cue?.endMs;
    const targetStart=Math.round(Number(segment?.start)*1000),targetEnd=Math.round(Number(segment?.end)*1000);
    const nextStart=index+1<sourceSegments.length?Math.round(Number(sourceSegments[index+1]?.start)*1000):Math.round(videoDuration*1000);
    if(!Number.isInteger(audioStart)||!Number.isInteger(audioEnd)||audioStart<lastAudioEnd||audioStart<0||audioEnd<=audioStart||
       !Number.isInteger(targetStart)||!Number.isInteger(targetEnd)||targetStart<lastSourceEnd||targetStart<0||targetEnd<=targetStart||
       targetEnd>videoDuration*1000+2||targetStart+(audioEnd-audioStart)>nextStart)
      throw Error("studio_narration_line_overflow");
    const offset=targetStart-audioStart;
    speech.push([audioStart,audioEnd,targetStart,targetEnd]);
    let group=[];
    if(!Array.isArray(cue.words)||!cue.words.length)throw Error("studio_missing_timing");
    for(const word of cue.words){
      const text=word.text;
      const a=word.startMs+offset,b=word.endMs+offset;
      if(!text||forbidden.test(text)||/\s/u.test(text)||length(text)>18||!Number.isInteger(a)||!Number.isInteger(b)||
         a<last||b-a<20||b>60000||word.startMs<audioStart||word.endMs>audioEnd)throw Error("studio_timing");
      if(group.length===2||group.reduce((n,w)=>n+length(w[0]),0)+length(text)>24){
        result.push(group);group=[];
      }
      group.push([text,a,b]);last=b;
    }
    if(group.length)result.push(group);
    lastAudioEnd=audioEnd;lastSourceEnd=targetEnd;
  }
  if(result.length>100)throw Error("studio_timing");
  return {groups:result,speech};
}
export function toStudioWordGroups(cues) {
  const normalized=cues?.map(c=>({...c,startMs:c.startMs??c.words?.[0]?.startMs,endMs:c.endMs??c.words?.at(-1)?.endMs}));
  return toStudioNarration(normalized,normalized?.map(c=>({start:c.startMs/1000,end:c.endMs/1000})),60).groups;
}
export function studioPacket(video,audio,groups,topic="general",speech) {
  if(!(video instanceof Uint8Array)||!(audio instanceof Uint8Array)||video.length<32||video.length>20*mib||
     audio.length<1000||audio.length>2*mib||String.fromCharCode(...video.subarray(4,8))!=="ftyp")
    throw Error("studio_media");
  const meta=new TextEncoder().encode(JSON.stringify({groups,topic,...(speech?{speech}:{})}));
  if(meta.length>48*1024)throw Error("studio_metadata");
  const header=new Uint8Array(8), dv=new DataView(header.buffer);
  dv.setUint32(0,meta.length);dv.setUint32(4,audio.length);
  return new Blob([header,meta,audio,video],{type:"application/octet-stream"});
}
