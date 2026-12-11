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
  if(!lines.some(x=>/[Ø¢-ÛŒ]/u.test(x)))err("studio_not_persian");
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
    const nextStart=index+1<sourceSegments.length?Math.round(Number(sourceSegments[index+1]?.star×­;¶‰žËkºwµçYŠ]ØZ]™XÙZ\ËœØ]™Q[]™\žJ\›Ý™Y™XÙZ\
HOO]YJ]›ÝÈ\œ›ÜŠœÝY[×Ù[]™\žWÜ™XÙZ\Ý[˜ÛÛ™š\›YYŠNÂˆ™]\›ˆÜÝ]Nˆ™[]™\™YŸNÂŸCB