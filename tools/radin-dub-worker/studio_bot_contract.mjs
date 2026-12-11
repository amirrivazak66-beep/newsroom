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
const speakerOf=s=>String(s?.speaker_id??s?.speakerId??s?.speaker??"").trim();
const unitOf=s=>String(s?.speech_unit_id??s?.speechUnitId??s?.unit_id??s?.unitId??"").trim();
const sentenceEnd=s=>/[.!?؟۔…]["'»”)]*$/u.test(String(s||"").trim());
const wordCount=s=>(String(s||"").trim().match(/\S+/gu)||[]).length;
export function buildStudioSpeechPlan(lines,transcriptSegments,editedSegments,videoDuration) {
  if(!Array.isArray(lines)||!lines.length||!Array.isArray(transcriptSegments)||
     transcriptSegments.length!==lines.length||
     (editedSegments!==undefined&&editedSegments!==null&&(!Array.isArray(editedSegments)||editedSegments.length!==lines.length))||
     !Number.isFinite(videoDuration)||videoDuration<1||videoDuration>60)
    throw Error("studio_missing_source_timing");
  const durationMs=Math.round(videoDuration*1000),segments=[];let previousEnd=0;
  for(let i=0;i<lines.length;i++){
    const raw=transcriptSegments[i],timing=editedSegments?.[i]||raw;
    const start=Number(timing?.start),end=Number(timing?.end),text=String(raw?.text||"").trim();
    if(typeof lines[i]!=="string"||!lines[i].trim()||forbidden.test(lines[i])||!text||
       !Number.isFinite(start)||!Number.isFinite(end))throw Error("studio_source_timing_invalid");
    const startMs=Math.round(start*1000),endMs=Math.round(end*1000);
    if(startMs<0||endMs<=startMs||endMs>durationMs+2||startMs<previousEnd)
      throw Error("studio_source_timing_invalid");
    segments.push({startMs,endMs,text,speaker:speakerOf(raw),unit:unitOf(raw)});previousEnd=endMs;
  }
  const groups=[];let current=[];
  for(let i=0;i<segments.length;i++){
    if(i){
      const prev=segments[i-1],next=segments[i],gap=next.startMs-prev.endMs;
      const speakerBoundary=(prev.speaker||next.speaker)&&prev.speaker!==next.speaker;
      const unitBoundary=(prev.unit||next.unit)&&prev.unit!==next.unit;
      if(gap>=300||speakerBoundary||unitBoundary||sentenceEnd(prev.text)){
        groups.push(current);current=[];
      }
    }
    current.push(i);
  }
  if(current.length)groups.push(current);
  const units=groups.map((indexes,index)=>{
    const first=indexes[0],last=indexes.at(-1),startMs=segments[first].startMs,endMs=segments[last].endMs;
    const windowEndMs=index+1<groups.length?segments[groups[index+1][0]].startMs:durationMs;
    const text=indexes.map(i=>lines[i].trim().replace(/\s+/gu," ")).join(" ");
    const compact=Array.from(text.replace(/\s+/gu,"" )).length;
    const words=wordCount(text);
    // Conservative pacing estimate. Actual provider word timings remain the final guard.
    const estimatedDurationMs=Math.ceil(Math.max(words*250,compact*63)*1.12+
      (Array.from(text.matchAll(/[,،;؛:]/gu)).length*90));
    return {index,lineIndexes:indexes,firstLine:first+1,lastLine:last+1,startMs,endMs,windowEndMs,
      windowMs:windowEndMs-startMs,text,sourceText:indexes.map(i=>segments[i].text).join(" "),estimatedDurationMs};
  });
  return {version:"speech-unit-v1",durationMs,sourceLineCount:lines.length,units,
    issues:units.filter(u=>u.estimatedDurationMs>u.windowMs).map(u=>({firstLine:u.firstLine,lastLine:u.lastLine,
      estimatedDurationMs:u.estimatedDurationMs,availableMs:u.windowMs}))};
}
function normalizeStudioSpeechCues(cues,plan){
  if(!Array.isArray(cues)||!Array.isArray(plan?.units)||!plan.units.length)throw Error("studio_missing_timing");
  if(cues.length===plan.units.length)return cues;
  if(cues.length!==plan.sourceLineCount)throw Error("studio_missing_timing");
  return plan.units.map(unit=>{
    const first=cues[unit.lineIndexes[0]],last=cues[unit.lineIndexes.at(-1)];
    const rows=unit.lineIndexes.map(i=>cues[i]);
    if(rows.some(c=>!c||!Array.isArray(c.words)||!c.words.length||!Number.isInteger(c.startMs)||!Number.isInteger(c.endMs)))
      throw Error("studio_missing_timing");
    return {text:unit.text,startMs:first.startMs,endMs:last.endMs,words:rows.flatMap(c=>c.words)};
  });
}
export function toStudioNarration(cues,plan,videoDuration) {
  const result=[],speech=[];let lastWord=0,lastAudioEnd=0;
  if(!Number.isFinite(videoDuration)||videoDuration<1||videoDuration>60||plan?.durationMs!==Math.round(videoDuration*1000))
    throw Error("studio_missing_source_timing");
  const normalized=normalizeStudioSpeechCues(cues,plan);
  for(let index=0;index<normalized.length;index++){
    const cue=normalized[index],unit=plan.units[index],audioStart=cue.startMs,audioEnd=cue.endMs;
    if(!Number.isInteger(audioStart)||!Number.isInteger(audioEnd)||audioStart<lastAudioEnd||audioStart<0||audioEnd<=audioStart||
       unit.startMs+(audioEnd-audioStart)>unit.windowEndMs)
      throw Error(`studio_narration_review_required_${unit.firstLine}_${unit.lastLine}`);
    const offset=unit.startMs-audioStart;let group=[];
    if(!Array.isArray(cue.words)||!cue.words.length)throw Error("studio_missing_timing");
    for(const word of cue.words){
      const text=String(word?.text||"");
      const a=Number(word?.startMs)+offset,b=Number(word?.endMs)+offset;
      if(!text||forbidden.test(text)||/\s/u.test(text)||length(text)>18||!Number.isInteger(a)||!Number.isInteger(b)||
         a<lastWord||b-a<20||b>unit.windowEndMs||word.startMs<audioStart||word.endMs>audioEnd)
        throw Error("studio_timing");
      if(group.length===2||group.reduce((n,w)=>n+length(w[0]),0)+length(text)>24){result.push(group);group=[];}
      group.push([text.replace(/\.(?=$)/u,""),a,b]);lastWord=b;
    }
    if(group.length)result.push(group);
    speech.push([audioStart,audioEnd,unit.startMs,unit.endMs]);lastAudioEnd=audioEnd;
  }
  if(result.length>100)throw Error("studio_timing");
  return {groups:result,speech};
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
