import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Approved Radin vertical subtitle design, kept operator-disabled until editorial and cost wiring is verified.
export const STUDIO_PRESET = Object.freeze({id:"radin-studio-goldline-v1",width:720,height:1280,
  font:"Noto Sans Arabic",size:140,stroke:9,shadow:10,gold:"38CFFF",maxLines:2});
export const STUDIO_EDITORIAL_PROMPT = [
  "Write a natural Persian narration grounded only in the supplied media transcript, timestamps and visual notes.",
  "Open with a short question or contrast that helps a first-time viewer identify the subject and that can be shown by the first scene.",
  "Do not invent a shot, claim, number, outcome, action or quote. Explain what the viewer is seeing before interpreting it.",
  "Use short conversational sentences and clear transitions; avoid ads, follow requests and unrelated filler.",
  "Include a short hook and chronological narration scenes with visual references; return for editorial approval.",
  "The approved narration is the single source for the words spoken and shown; omit sentence-ending periods only from the displayed subtitles.",
  "Never drop or accelerate narration to fit; flag a longer timeline for review before rendering if necessary."
].join("\n");
const fail=code=>{throw new Error(code);};
const safeMs=x=>Number.isSafeInteger(x)&&x>=0&&x<=300000;
const stripDot=t=>t.replace(/[.。]+$/u,"");
const st=t=>{const c=Math.round(t/10);return [Math.floor(c/360000),
 String(Math.floor(c/6000)%60).padStart(2,"0"),String(Math.floor(c/100)%60).padStart(2,"0")].join(":")+"."+String(c%100).padStart(2,"0");};
const underline="{\\an7\\pos(269,1187)\\bord0\\shad0\\blur0.35\\1c&H0038CFFF&\\p1}m 4 0 l 178 0 b 183 0 183 8 178 8 l 4 8 b -1 8 -1 0 4 0";
const TITLE="[Script Info]\nScriptType: v4.00+\nPlayResX: 720\nPlayResY: 1280\nScaledBorderAndShadow: yes\nWrapStyle: 2\n\n"+
 "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"+
 "Style: Studio,Noto Sans Arabic,140,&H00FFFFFF,&H0000CFFF,&H00000000,&H4A000000,-1,0,0,0,100,100,0,0,1,9,10,2,36,36,165,-1\n\n"+
 "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n";
const lineEvent=(layer,start,end,payload)=>"Dialogue: "+[layer,st(start),st(end),"Studio","","0","0","0","",payload].join(",");
const horizontalMargin=36;
const lineWidth=STUDIO_PRESET.width-2*horizontalMargin-4;

function measureLines(lines) {
  const width=STUDIO_PRESET.width*2;
  const height=320;
  const header=TITLE.replace("PlayResX: 720",`PlayResX: ${width}`).replace("PlayResY: 1280",`PlayResY: ${height}`);
  const events=lines.map((line,i)=>lineEvent(0,i*100,(i+1)*100,
    `{\\an2\\pos(${width/2},280)\\xshad0\\yshad10\\blur0.45}\u202b${line}\u202c`));
  const directory=mkdtempSync(join(tmpdir(),"radin-subtitle-"));
  try {
    writeFileSync(join(directory,"widths.ass"),header+events.join("\n")+"\n");
    // Measure the shaped text and dark stroke against a midtone background.
    const result=spawnSync("ffmpeg",["-v","error","-nostdin","-f","lavfi","-i",`color=gray:s=${width}x${height}:r=10`,
      "-vf","ass=widths.ass,negate,bbox=min_val=140,metadata=print:key=lavfi.bbox.w:file=-",
      "-frames:v",String(lines.length),"-f","null","-"],
      {cwd:directory,encoding:"utf8",timeout:120_000,maxBuffer:8*1024*1024});
    if(result.status!==0)fail("studio_layout_review");
    const widths=new Map();
    for(const match of result.stdout.matchAll(/^frame:\s*(\d+)[^\n]*\nlavfi\.bbox\.w=(\d+)$/gm)){
      widths.set(lines[Number(match[1])],Number(match[2]));
    }
    if(widths.size!==lines.length)fail("studio_layout_review");
    return widths;
  } finally {
    rmSync(directory,{recursive:true,force:true});
  }
}

function wrap(words,widths) {
  const rows=[]; let row=[];
  for(let i=0;i<words.length;i++){
    const word=words[i].text;
    if(widths.get(word)>lineWidth)fail("studio_layout_review");
    if(row.length){
      const line=[...row,i].map(k=>words[k].text).join(" ");
      const width=widths.get(line);
      if(row.length>=4||width===undefined||width>lineWidth){
        rows.push(row);row=[];
      }
    }
    row.push(i);
  }
  if(row.length)rows.push(row);
  return rows;
}
// Inputs must be bound to the approved, current script and verified speech-timing checkpoint.
// Layout never rewrites spoken words. No paid calls, credentials, or publishing here.
export function renderStudioAss(cues) {
  if(!Array.isArray(cues)||cues.length<1||cues.length>160)fail("studio_timing_review");
  let prev=0;
  const candidates=new Set();
  const itemsByCue=cues.map(cue=>{
    const words=cue?.words;
    if(typeof cue?.text!=="string"||!Array.isArray(words)||!words.length||
      cue.text.trim().split(/\s+/u).join(" ")!==words.map(x=>x?.text).join(" "))
      fail("studio_text_mismatch");
    for(const w of words){
      if(typeof w?.text!=="string"||/[{}\\\r\n\u202a-\u202e\u2066-\u2069]/u.test(w.text)||
        !safeMs(w.startMs)||!safeMs(w.endMs)||w.startMs<prev||w.endMs<w.startMs+10)fail("studio_timing_review");
      prev=w.startMs;
    }
    const items=words.map(w=>({...w,text:stripDot(w.text)})).filter(w=>w.text);
    for(let i=0;i<items.length;i++){
      if(Array.from(items[i].text).length>13)fail("studio_layout_review");
      for(let j=i;j<Math.min(i+4,items.length);j++){
        const line=items.slice(i,j+1).map(w=>w.text).join(" ");
        if(Array.from(line).length>13)break;
        candidates.add(line);
      }
    }
    return items;
  });
  if(!candidates.size)fail("studio_no_visible_words");
  const widths=measureLines([...candidates]);
  const e=[]; let displayed=0;
  for(const [cueIndex,cue] of cues.entries()){
    const items=itemsByCue[cueIndex];
    if(!items.length)continue;
    const rows=wrap(items,widths);
    for(let i=0;i<rows.length;i+=2){
      const group=rows.slice(i,i+2), indices=group.flat();
      const last=indices.at(-1),first=indices[0];
      const next = items[last+1]?.startMs ?? Math.min(
        safeMs(cue.endMs)?Math.max(cue.endMs,items[last].endMs):items[last].endMs,
        cues[cueIndex+1]?.words?.[0]?.startMs??300000);
      if(next<=items[last].startMs||st(next)===st(items[last].startMs))fail("studio_timing_review");
      for(const [j,index] of indices.entries()){
        const end=(j+1<indices.length)?items[indices[j+1]].startMs:next;
        const start=items[index].startMs;
        if(start>=end||st(start)===st(end))fail("studio_timing_review");
        const fade=j===0?"\\fad(55,0)":j+1===indices.length?"\\fad(0,50)":"";
        const text=group.map(r=>"\u202b"+r.map(k=>k===index?"{\\1c&H0038CFFF&}"+items[k].text+
          "{\\1c&H00FFFFFF&}":items[k].text).join(" ")+"\u202c").join("\\N");
        e.push(lineEvent(0,start,end,"{\\an2\\pos(360,1167)\\xshad0\\yshad10\\blur0.45"+fade+"}"+text));
        displayed++;
      }
      e.push(lineEvent(1,items[first].startMs,next,underline));
    }
  }
  if(!displayed)fail("studio_no_visible_words");
  return {ass:TITLE+e.join("\n")+"\n",displayedWords:displayed};
}
