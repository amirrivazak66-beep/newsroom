/** Plan exact source coverage with resumable bounded windows. No provider calls. */
const len=s=>Array.from(s).length;
const words=s=>s.trim().split(/\s+/gu);
const alignedText=s=>words(s).join(" ");
export function planLongStudio(cues,durationMs,{maxPartMs=36000,maxPartCharacters=650}={}){
 const fail=()=>{throw Error("studio_long_invalid_timing");};
 if(!Number.isSafeInteger(durationMs)||durationMs<1000||!Array.isArray(cues)||!cues.length||
    !Number.isSafeInteger(maxPartMs)||maxPartMs<4000||maxPartMs>45000||
    !Number.isSafeInteger(maxPartCharacters)||maxPartCharacters<100||maxPartCharacters>900)fail();
 let prior=0; const units=[];
 for(const cue of cues){
   if(!Number.isSafeInteger(cue?.startMs)||!Number.isSafeInteger(cue?.endMs)||
      cue.startMs<prior||cue.endMs<=cue.startMs||cue.endMs>durationMs||
      typeof cue.text!=="string"||!cue.text.trim()||/[<>\u0000-\u001f]/u.test(cue.text))fail();
   prior=cue.endMs;
   const content=words(cue.text);const ms=cue.endMs-cue.startMs;
   if(content.some(w=>len(w)>maxPartCharacters))fail();
   // An unusually long source cue is partitioned at word boundaries, not truncated.
   let start=0, buf=[];
   const boundary=i=>cue.startMs+Math.round(ms*i/content.length);
   for(let i=0;i<content.length;i++){
    const proposed=[...buf,content[i]];
    if(buf.length&&(len(proposed.join(" "))>maxPartCharacters||boundary(i+1)-boundary(start)>maxPartMs)){
     units.push({startMs:boundary(start),endMs:boundary(i),text:buf.join(" ")});start=i;buf=[];
    }
    buf.push(content[i]);
   }
   units.push({startMs:boundary(start),endMs:cue.endMs,text:buf.join(" ")});
 }
 const parts=[];let cursor=0,i=0;
 const push=(end,text)=>{
   if(end<=cursor||end-cursor>maxPartMs)fail();
   parts.push({index:parts.length,startMs:cursor,endMs:end,text,characters:len(text),needsSpeech:!!text});
   cursor=end;
 };
 while(i<units.length){
   const u=units[i];
   while(u.startMs>cursor&&u.endMs-cursor>maxPartMs){
    push(Math.min(u.startMs,cursor+maxPartMs),"");
   }
   if(u.endMs-cursor>maxPartMs)fail();
   let end=u.endMs,speech=u.text;i++;
   while(i<units.length){
    const v=units[i],next=speech+"\n"+v.text;
    if(v.endMs-cursor>maxPartMs||len(next)>maxPartCharacters)break;
    speech=next;end=v.endMs;i++;
   }
   // Cut in the gap where possible so the next part never starts mid-word.
   const nextStart=units[i]?.startMs??durationMs;
   const safe=Math.min(cursor+maxPartMs,nextStart);
   push(Math.max(end,safe),speech);
 }
 while(cursor<durationMs)push(Math.min(durationMs,cursor+maxPartMs),"");
 if(alignedText(parts.filter(p=>p.needsSpeech).map(p=>p.text).join(" "))!==alignedText(cues.map(c=>c.text).join(" ")))fail();
 return {parts,durationMs,totalCharacters:parts.reduce((s,p)=>s+p.characters,0)};
}
