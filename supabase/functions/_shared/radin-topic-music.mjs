// Pure offline mixer for the Radin narration worker. Mono signed 16-bit PCM, 24 kHz.
export const MUSIC_SAMPLE_RATE = 24000;
const profiles = Object.freeze({
  science: Object.freeze({name:"curiosity", bpm:88, roots:[45,41,48,43], lift:[0,7,10,12], gain:.90}),
  economy: Object.freeze({name:"steady", bpm:80, roots:[46,43,48,41], lift:[0,5,7,12], gain:.70}),
  culture: Object.freeze({name:"warm", bpm:75, roots:[48,45,41,43], lift:[0,4,7,12], gain:.77}),
  sport: Object.freeze({name:"motion", bpm:108, roots:[43,41,46,48], lift:[0,7,12,14], gain:.91}),
  technology: Object.freeze({name:"precision", bpm:96, roots:[45,48,43,46], lift:[0,5,9,12], gain:.79}),
  social: Object.freeze({name:"human", bpm:72, roots:[48,45,43,41], lift:[0,4,9,12], gain:.68}),
});
const tags = Object.freeze({
  science:"science",health:"science",economy:"economy",finance:"economy",culture:"culture",
  sport:"sport",sports:"sport",technology:"technology",tech:"technology",social:"social",
  "علم":"science","سلامت":"science","اقتصاد":"economy","فرهنگ":"culture",
  "ورزش":"sport","فناوری":"technology","اجتماعی":"social",
});
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function musicPlan({topic="",sensitive=false,seed=0}={}) {
  const clean=typeof topic==="string"?topic.normalize("NFC").trim().toLowerCase():"";
  const family=own(tags,clean);
  // No automatic dramatic or upbeat score for sensitive/unknown/political/urgent items.
  if(sensitive!==false||!family)return Object.freeze({name:"silence"});
  if(!Number.isSafeInteger(seed))throw Error("music_seed_invalid");
  return Object.freeze({...profiles[family],variant:(seed>>>0)%7});
}
const semitone=m=>440*2**((m-69)/12);
const wave=(m,t)=>Math.sin(2*Math.PI*semitone(m)*t);
const note=(m,t)=>t<0||t>.9?0:Math.min(t/.015,1)*Math.exp(-5*t)*(wave(m,t)+.12*wave(m+12,t));
/** Uses only reviewed editorial topic/flags. No external music search, billing, or narration retiming. */
export function mixRadinMusic(narration, editorial={}) {
  if(!(narration instanceof Int16Array)||narration.length<2400||narration.length>180*MUSIC_SAMPLE_RATE)
    throw Error("music_input_invalid");
  const plan=musicPlan(editorial);
  if(plan.name==="silence")return {pcm:narration.slice(),plan};
  const pcm=new Int16Array(narration.length);
  const dur=pcm.length/MUSIC_SAMPLE_RATE, beat=60/plan.bpm;
  const bassCf=1-Math.exp(-1/(MUSIC_SAMPLE_RATE*.021)), relCf=1-Math.exp(-1/(MUSIC_SAMPLE_RATE*.32));
  const pattern=[0,1,2,1,3,2,1,2];let env=0;
  for(let i=0;i<pcm.length;i++){
    const t=i/MUSIC_SAMPLE_RATE,v=narration[i]/32768;
    const a=Math.abs(v);env+=(a-env)*(a>env?bassCf:relCf);
    const duck=clamp(1-env*11,.19,1);
    const bar=Math.floor(t/(beat*4)), within=t-bar*4*beat;
    const root=plan.roots[(bar+plan.variant)%4];const eighth=Math.floor(within/(beat/2));
    const offset=within-eighth*(beat/2), tone=root+12+plan.lift[pattern[(eighth+plan.variant)%8]];
    const attack=(bar%4===0?1:.72)*(eighth%2===0?1:.67);
    const bass=note(root,within%(beat*2))*.30;
    const pad=(wave(root+12,t)+.55*wave(root+19,t))*.075*clamp(Math.min(within,4*beat-within)/.19,0,1);
    const hooks=note(tone,offset)*.55*attack;
    const fade=clamp(Math.min(t/.30,(dur-t)/.8),0,1);
    const bed=(bass+pad+hooks)*.052*plan.gain*duck*fade;
    const headroom=Math.max(0,.985-Math.abs(v));
    pcm[i]=clamp(Math.round((v+clamp(bed,-headroom,headroom))*32768),-32768,32767);
  }
  return {pcm,plan};
}
