import { STORY, storyFits } from "./story-layout.mjs";
import { NATIVE_POSTER_VERSION, RADIN_REPRODUCTION_SIGNATURE, directedMeasure } from "./native-reproduction.mjs";
import { storyRowIcon } from "./story-editorial-illustrated.mjs";

const html = s=>String(s??"").replace(/[&<>"']/gu,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
const fa = s=>String(s).replace(/[0-9]/gu,c=>"۰۱۲۳۴۵۶۷۸۹"[Number(c)]);
function isManualStorySourceOutput(job) {
  const receipt=job?.outputs?.[0];
  return receipt?.render_version==="user-approved-artwork-v1" && /^[a-f0-9]{64}$/u.test(receipt.sha256??"");
}
export function nativeStorySource(item, jobs, actor) {
  if (!item || String(item.telegram_chat_id)!==String(actor) || item.review_status==="rejected") return null;
  return (jobs??[]).find(job=>{
    const current=job.state==="ready"&&job.source_revision===item.editorial_revision;
    const applied=job.state==="applied"&&job.source_revision+1===item.editorial_revision&&item.instagram_media?.[0]?.file_id===job.outputs?.[0]?.file_id;
    return job.item_id===item.id && String(job.actor_id)===String(actor) && (current||applied) &&
      job.output_count===1 && job.outputs?.length===1 && job.outputs[0]?.type==="photo" &&
      (job.outputs[0]?.render_version===NATIVE_POSTER_VERSION ||
        isManualStorySourceOutput(job) ||
        (job.outputs[0]?.render_version==="radin-reference-map-v1" && job.copy?.reference_visual?.family==="map" && job.copy.reference_visual.reviewed===true && job.copy.reference_visual.mediaKey===job.input_snapshot?.media?.[job.copy.reference_visual.sourceIndex-1]?.storage_path)) &&
      !!job.outputs[0]?.file_id &&
      job.copy?.posters?.length===1&&
      (isManualStorySourceOutput(job) || (typeof job.copy.caption==="string"&&job.copy.caption.trimEnd().endsWith(RADIN_REPRODUCTION_SIGNATURE)));
  })??null;
}
const palette = [
  [/اقتصاد|مالی|پول|درآمد|مسکن/u,"#ebcc8d","#233627","#45614a","M0 56h110M14 48v-17h15v17m24 0V15h15v33m20 0V2h15v46"],
  [/ورزش|فوتبال|تیم/u,"#c0e8ba","#192d31","#2e5b55","M0 25h110M56 2v46M41 25a15 15 0 1 1 30 0 15 15 0 1 1-30 0"],
  [/جامعه|اجتماع|رابطه/u,"#c1e6e1","#172e3c","#386578","M3 43L30 8l33 37 39-40M30 8h72"],
  [/سیاسی|سیاست/u,"#f0cadf","#2a2439","#554262","M0 52h110M8 16h92L54 0ZM15 20v30m39-30v30m39-30v30"],
  [/علم|آموزش|فناوری/u,"#bedbff","#222e47","#435777","M0 48l27-37 27 33L80 1l27 34"],
];
function storyLines(value,max,count) {
  const words=fa(value).trim().split(/\s+/u).filter(Boolean);
  if (!words.length||words.some(w=>Array.from(w).length>max)) throw Error("story_reflow_required");
  const out=[];
  for(const w of words) {
    if(!out.length || (out.at(-1)+" "+w).length>max)out.push(w);
    else out[out.length-1]+=" "+w;
  }
  if(out.length>count)throw Error("story_reflow_required");
  return out;
}
export function renderNativeStory(plan, logoData) {
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/u.test(logoData)) throw Error("story_logo_unavailable");
  if (!plan || !Array.isArray(plan.rows) || plan.rows.length>10) throw Error("story_reflow_required");
  const [,accent,bg,card,mark]=palette.find(([r])=>r.test(plan.kicker+" "+plan.headline)) ??
    [null,"#f0d7a1","#172a3d","#324b61","M0 7h112M0 27h80M0 47h100"];
  const t=(s,x,y,px,fill="#faf5df",direction="rtl")=>'<text x="'+x+'" y="'+y+'" font-family="Vazirmatn" font-weight="'+(px>=70?900:px>=34?500:700)+'" font-size="'+px+'" text-anchor="middle" direction="'+direction+'" fill="'+fill+'">'+html(fa(s))+'</text>';
  const headline=storyLines(plan.headline,23,3), headlinesY=headline.length===3?385:435;
  const labels=storyLines(plan.kicker,24,1);
  const x=44,w=992,top=657,end=1445,laneGap=18;
  const hasData=plan.rows.some(r=>r.value);
  const cols=hasData?1:(plan.rows.length>3?2:1);
  const count=Math.ceil(plan.rows.length/cols);
  const cardH=count?Math.min(hasData?116:210,Math.floor((end-top-(count-1)*laneGap)/count)):0;
  if (count&&cardH<(hasData?58:135))throw Error("story_reflow_required");
  const grid=plan.rows.map(({label,value},i)=>{
    const row=Math.floor(i/cols), col=i%cols,onRow=Math.min(cols,plan.rows.length-row*cols);
    const cw=(w-(cols-1)*laneGap)/cols,cx=x+(w-onRow*cw-(onRow-1)*laneGap)/2+(onRow-1-col)*(cw+laneGap),cy=top+row*(cardH+laneGap);
    if(!storyFits({x:cx,y:cy,width:cw,height:cardH}))throw Error("story_reflow_required");
    const box='<rect x="'+cx+'" y="'+cy+'" width="'+cw+'" height="'+cardH+'" rx="'+(hasData?18:27)+'" fill="'+card+'" stroke="'+accent+'" stroke-opacity=".38"/>';
    const lines=storyLines(label,hasData?31:cols===2?24:31,hasData&&cardH<86?1:2);
    if(hasData) {
      const val=storyLines(value,16,1)[0];
      return box+storyRowIcon(label,cx+36,cy+cardH/2,accent)+lines.map((l,j)=>t(l,cx+648,cy+cardH/2+12+(j-(lines.length-1)/2)*32,34)).join("")+
        '<path d="M'+(cx+313)+' '+(cy+13)+'v'+(cardH-26)+'" stroke="'+accent+'" stroke-opacity=".45"/>'+t(val,cx+153,cy+cardH/2+14,37,accent,directedMeasure(val));
    }
    return box+storyRowIcon(label,cx+36,cy+30,accent)+'<circle cx="'+(cx+cw-41)+'" cy="'+(cy+32)+'" r="16" fill="#192d31" stroke="'+accent+'" stroke-opacity=".7"/>'+
      t(i+1,cx+cw-41,cy+40,22,accent)+lines.map((l,j)=>t(l,cx+cw/2,cy+cardH/2+30+(j-(lines.length-1)/2)*40,34)).join("");
  }).join("");
  const brief=count?"":'<rect x="44" y="730" width="992" height="546" rx="36" fill="'+card+'"/>'+
    storyLines(plan.takeaway,23,5).map((s,i)=>t(s,540,862+i*74,49)).join("");
  const unit=plan.unit?t(storyLines(plan.unit,47,1)[0],540,1498,31,accent):"";
  if(!storyFits({x:44,y:220,width:992,height:1469}))throw Error("story_reflow_required");
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+STORY.width+'" height="'+STORY.height+'" viewBox="0 0 1080 1920">'+
    '<defs><linearGradient id="story-base" x2="0" y2="1"><stop stop-color="'+bg+'"/><stop offset="1" stop-color="#081922"/></linearGradient></defs>'+
    '<rect width="1080" height="1920" fill="url(#story-base)"/>'+
    '<g fill="none" stroke="'+accent+'" stroke-opacity=".26"><path d="M0 147Q300 190 535 113T1080 103M0 121Q270 147 535 81T1080 77M0 1835Q260 1770 530 1837T1080 1814M0 1881Q270 1805 530 1880T1080 1851"/><circle cx="185" cy="147" r="13"/><circle cx="780" cy="78" r="17"/><circle cx="420" cy="1810" r="12"/></g>'+
    '<image x="790" y="203" width="240" height="157" preserveAspectRatio="xMidYMid meet" href="'+logoData+'"/>'+
    '<rect x="62" y="255" width="350" height="60" rx="32" fill="'+card+'" stroke="'+accent+'"/>'+t(labels[0],237,296,33,accent)+
    '<g transform="translate(485 258)" fill="none" stroke="'+accent+'" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="'+mark+'"/></g>'+
    headline.map((s,i)=>t(s,540,headlinesY+i*77,74,i===headline.length-1?accent:"#fff6df")).join("")+
    '<path d="M44 621H1036" stroke="'+accent+'" stroke-opacity=".52"/>'+grid+brief+unit+
    t(RADIN_REPRODUCTION_SIGNATURE,540,1568,30,accent)+
    '<rect x="44" y="1590" width="992" height="88" rx="28" fill="#0b2330"/>'+
    '<g transform="translate(168 1613)"><circle cx="20" cy="20" r="19" fill="#204b5d" stroke="#99d0e7"/><path d="M9 19l23-9-5 20-7-6-4 3 2-6 10-9-14 8z" fill="#d3efff"/></g>'+
    '<g transform="translate(886 1613)"><circle cx="20" cy="20" r="19" fill="#227aa5" stroke="#a8dcec"/><path d="M7 15l6-9 7-1 3 4-6 4-2 5-7 1zm9 5 7 3-4 8-2 4-3-7zm9-8 4-4 5 7-2 6-5-3-5-1zm0 10 5 3-4 6-2-4z" fill="#bdea9b"/></g>'+
    t("@RadinNews",317,1646,35,"#fbf2da","ltr")+'<path d="M540 1610v48" stroke="'+accent+'" stroke-opacity=".5"/>'+
    t("khabarradin.ir",765,1646,35,"#fbf2da","ltr")+'</svg>';
}
