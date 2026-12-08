import {buildAdaptivePoster} from './adaptive-poster.mjs';
import {hasGraphicRebuild,rebuildSourceGraphic} from './graphic-rebuild.mjs';
import { RADIN_INFOGRAPHIC_LOGO_BASE64 } from '../radin-infographic-studio/radin-logo.mjs';
export const POSTER_RENDER_VERSION='reference-gold-v6';
const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
const faDigits=s=>String(s).replace(/[0-9٠-٩]/g,c=>'۰۱۲۳۴۵۶۷۸۹'['0123456789٠١٢٣٤٥٦٧٨٩'.indexOf(c)%10]);
const headlineKey=s=>clean(s).replace(/[^\p{L}\p{N}]/gu,'');

export function referencePosterDisplay(poster,context={}){
 const percentage=String(poster.highlight||'').match(/([0-9۰-۹٠-٩]+(?:[.,٫٬][0-9۰-۹٠-٩]+)?)\s*(?:٪|%|درصد)/u);
 const source=clean(poster.source_label||'');
 const firstSentence=String(poster.body||'').match(/^.*?[.؟!](?:\s|$)/u)?.[0]?.trim();
 const summary=clean(poster.summary||(firstSentence&&firstSentence.length<=100?firstSentence:poster.highlight_label));
 const explicit=[poster.headline_top,poster.headline_bottom].map(clean);
 return {
  kicker:clean(poster.kicker)||'خبر روز',
  headline:explicit.every(Boolean)&&headlineKey(explicit.join(' '))===headlineKey(poster.headline)?explicit:null,
  metric:percentage?faDigits(percentage[1])+'٪':clean(poster.highlight),
  numericMetric:Boolean(percentage)||/^[0-9۰-۹٠-٩.,٫٬٪%]+$/.test(clean(poster.highlight)),
  metricLabel:String(poster.highlight_label||'').trim(),summary,source,
  imageNote:clean(poster.image_note),
  urban:/مسکن|تهران|شهر|ساخت/.test([poster.kicker,poster.headline,context.caption].join(' ')),
 };
}

// Decorative architectural strokes, never a data chart or geographic boundary.
function goldArchitecture(urban){
 const paths=[];
 for(let i=0;i<13;i++)paths.push('<path d="M0 '+(1190+i*5)+' Q250 '+(1210-i*4)+' 540 '+(1245+i)+' T1080 '+(1220+i*4)+'" fill="none" stroke="'+(i%3===0?'#d8a747':'#42627a')+'" stroke-opacity=".35" stroke-width=".8"/>');
 if(!urban)return paths.join('');
 const buildings=[[58,52,24],[90,75,31],[124,41,20],[148,62,27],[181,33,23],[213,45,19],[825,36,23],[853,62,21],[881,43,20],[907,78,25],[940,50,24],[975,35,22]];
 for(const [x,h,w] of buildings){paths.push('<path d="M'+x+' 1260v-'+h+'l'+w+' -7v'+(h+7)+' M'+(x+6)+' '+(1260-h+7)+'v'+(h-10)+'" fill="none" stroke="#d7aa4a" stroke-opacity=".6" stroke-width="1.3"/>');for(let j=0;j<3;j++)paths.push('<path d="M'+(x+11+j*5)+' '+(1260-h+10)+'v'+Math.max(4,h-16)+'" stroke="#cda550" stroke-opacity=".35" stroke-width=".8"/>');}
 paths.push('<path d="M1008 1265l7-59h10l7 59M1017 1206l-9-15 12-10 12 10-9 15M1008 1191h24M1011 1197h18M1020 1181v-35" fill="none" stroke="#e3b857" stroke-opacity=".8" stroke-width="1.5"/>');
 return paths.join('');
}

export function buildReferencePoster({poster,imageData,index,count,context={},previousLayout=false,headerLayout=false},{escape,fitText,geometry}){
 const d=referencePosterDisplay(poster,context),w=geometry.width,h=geometry.height;
 let headline=d.headline,headSize;
 if(headline){headSize=Math.min(90,Math.floor(950/(Math.max(...headline.map(s=>Array.from(s).length))*.52)));}
 else {const fitted=fitText(poster.headline,{max:88,min:54,width:21,height:214,spacing:1.17});headline=fitted.lines;headSize=fitted.size;}
 const headStep=headline.length>2?Math.min(83,headSize*1.18):112,headY=headline.length>2?610:headline.length===1?700:645;
 const labelExplicit=d.metricLabel.split(/\r?\n/).map(clean).filter(Boolean);
 let labelLines=labelExplicit,labelSize;
 if(labelExplicit.length>1){labelSize=Math.floor(Math.min(52,140/(labelExplicit.length*1.35),400/(Math.max(...labelExplicit.map(s=>s.length))*.5)));}
 else {const fitted=fitText(d.metricLabel,{max:52,min:29,width:16,height:144,spacing:1.3});labelLines=fitted.lines;labelSize=fitted.size;}
 labelSize=Math.min(labelSize,Math.floor(350/(.76*Math.max(1,...labelLines.map(line=>Array.from(line).length)))));
 const labelStep=labelSize*1.32,labelY=938-(labelLines.length-1)*labelStep/2+labelSize*.34;
 const metricLines=d.numericMetric?[d.metric]:fitText(d.metric,{max:120,min:40,width:7,height:165,spacing:1.15}).lines;
 const metricSize=Math.floor(Math.min(d.numericMetric?188:124,410/(Math.max(1,...metricLines.map(s=>Array.from(s).length))*(d.numericMetric?0.55:0.62)),(d.numericMetric?205:170)/(metricLines.length*1.1)));
 const metricStep=metricSize*1.12,metricY=943-(metricLines.length-1)*metricStep/2+metricSize*.34;
 const summary=fitText(d.summary,{max:36,min:26,width:48,height:92,spacing:1.3}),sourceY=summary.lines.length>1?1180:1154;
 const sourceSize=Math.max(18,Math.min(25,Math.floor(730/(Math.max(1,d.source.length)*.56))));
 const left=Math.max(0,Math.min(.8,Number(poster.photo_left)||0)),right=Math.min(1,Math.max(left+.15,Number(poster.photo_right)||1));
 const top=Math.max(0,Math.min(.4,Number(poster.photo_top)||0)),bottom=Math.min(1,Math.max(top+.15,Number(poster.photo_bottom)||.65));
 const text=(line,x,y,size,fill,extra='',limit=0)=>{const direction=extra.match(/direction="(ltr|rtl)"/)?.[1]||'rtl';return '<text x="'+x+'" y="'+y+'" direction="'+direction+'" text-anchor="middle" font-family="Vazirmatn" font-weight="900" font-size="'+size+'" fill="'+fill+'" '+extra.replace(/direction="(?:ltr|rtl)"/,'')+'>'+escape(line)+'</text>';};
 const logo='<image x="'+(previousLayout||headerLayout?860:839)+'" y="'+(previousLayout?38:headerLayout?9:61)+'" width="'+(previousLayout||headerLayout?172:190)+'" height="'+(previousLayout?156:headerLayout?119:153)+'" preserveAspectRatio="xMidYMid meet" href="data:image/png;base64,'+RADIN_INFOGRAPHIC_LOGO_BASE64+'"/>';
 const photo=poster.photo_usable===false||hasGraphicRebuild(poster)?'':'<svg x="'+(previousLayout?0:30)+'" y="'+(previousLayout?0:headerLayout?148:45)+'" width="'+(previousLayout?1080:headerLayout?1020:751)+'" height="'+(previousLayout?600:headerLayout?310:398)+'" viewBox="'+(left*w)+' '+(top*h)+' '+((right-left)*w)+' '+((bottom-top)*h)+'" preserveAspectRatio="'+(previousLayout?'xMidYMin slice':'xMidYMid meet')+'"><image href="'+imageData+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMid meet"/></svg>';
 if(!previousLayout&&!headerLayout&&count===1&&poster.graphic?.narrative&&poster.graphic?.topic){
  const panel=hasGraphicRebuild(poster)?rebuildSourceGraphic(poster.graphic,text):'';
  const adaptive=buildAdaptivePoster({graphic:poster.graphic,display:{...d,headline:poster.headline},logoData:'data:image/png;base64,'+RADIN_INFOGRAPHIC_LOGO_BASE64,panel,photo,text,fitText});
  if(adaptive)return adaptive;
 }
 const curves=Array.from({length:11},(_,i)=>'<path d="M0 '+(305+i*9)+' Q320 '+(390+i*6)+' 550 '+(365+i*7)+' T1080 '+(180+i*12)+'" stroke="#8b783e" stroke-opacity="'+(i%4===0?.34:.17)+'" stroke-width="'+(i%4===0?1.35:.8)+'" fill="none"/>').join('');
 const photoLayers=previousLayout
  ? photo+'<rect y="0" width="1080" height="190" fill="url(#top-shade)"/><rect y="355" width="1080" height="255" fill="url(#fade)"/>'
  : headerLayout?'<rect y="0" width="1080" height="136" fill="#04172b"/><path d="M32 136H1048" stroke="#ddb251" stroke-width="1.5"/>'+photo
  : '<ellipse cx="432" cy="216" rx="695" ry="286" fill="url(#glow)"/><g opacity=".7">'+curves+'</g>'+(hasGraphicRebuild(poster)?rebuildSourceGraphic(poster.graphic,text):photo);
 const accents=[];for(let i=0;i<13;i++){accents.push('<path d="M0 '+(468+i*7)+' L'+(168+i*6)+' '+(650+i*4)+'" stroke="#255777" stroke-opacity=".23" stroke-width=".6"/>');accents.push('<path d="M1080 '+(862+i*4)+' L'+(941-i*3)+' '+(965+i*8)+'" stroke="#255777" stroke-opacity=".15" stroke-width=".6"/>');}
 const heading=headline.map((line,i)=>text(line,540,headY+i*headStep+4,headSize,'#000b16','opacity=".62"',950)+text(line,540,headY+i*headStep,headSize,i===headline.length-1&&headline.length>1?'url(#gold-text)':'#fff4da','stroke-width=".6" stroke="'+(i?'#e4b64b':'#fff4da')+'" paint-order="stroke"',950)).join('');
 const metrics=metricLines.map((line,i)=>text(line,772,metricY+i*metricStep+5,metricSize,'#71420a','direction="'+(d.numericMetric?'ltr':'rtl')+'" stroke="#4b2e09" stroke-width="2.5"',400)+text(line,770,metricY+i*metricStep,metricSize,'url(#gold-text)','direction="'+(d.numericMetric?'ltr':'rtl')+'" stroke="#ffe89a" stroke-width=".6" paint-order="stroke"',400)).join('');
 const narrativeCallout=!previousLayout&&!headerLayout&&!d.metric&&d.summary&&hasGraphicRebuild(poster)&&poster.graphic.narrative
  ? '<rect x="86" y="834" width="908" height="210" rx="48" fill="url(#stat)" stroke="#d8ae59" stroke-width="1.7"/>'+
    text('نکتهٔ اصلی',540,888,28,'#edc764')+
    summary.lines.map((line,i)=>text(line,540,949+i*summary.step,summary.size,'#fff2d6','',820)).join('')
  : '';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">'+
  '<defs><linearGradient id="base" x2="0" y2="1"><stop stop-color="#0c2940"/><stop offset=".62" stop-color="#03172b"/><stop offset="1" stop-color="#071b30"/></linearGradient><radialGradient id="glow"><stop stop-color="#1b4058" stop-opacity=".7"/><stop offset="1" stop-color="#04172c" stop-opacity="0"/></radialGradient><linearGradient id="gold-text" x2=".18" y2="1"><stop stop-color="#fff5bd"/><stop offset=".32" stop-color="#f6cc61"/><stop offset=".62" stop-color="#d89b23"/><stop offset=".84" stop-color="#f8cf66"/><stop offset="1" stop-color="#c38a21"/></linearGradient><linearGradient id="pill" x2="0" y2="1"><stop stop-color="#fff0ad"/><stop offset=".52" stop-color="#e8b650"/><stop offset="1" stop-color="#bc801d"/></linearGradient><linearGradient id="cream" x2="1" y2=".25"><stop stop-color="#fff9e8"/><stop offset="1" stop-color="#e9d8b8"/></linearGradient><linearGradient id="stat" x2="1" y2=".6"><stop stop-color="#183e5a"/><stop offset=".5" stop-color="#082542"/><stop offset="1" stop-color="#00162b"/></linearGradient><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#04172b" stop-opacity="0"/><stop offset=".55" stop-color="#04172b" stop-opacity=".18"/><stop offset="1" stop-color="#04172b"/></linearGradient><linearGradient id="top-shade" x2="0" y2="1"><stop stop-color="#001425" stop-opacity=".92"/><stop offset=".48" stop-color="#001425" stop-opacity=".25"/><stop offset="1" stop-color="#001425" stop-opacity="0"/></linearGradient><clipPath id="stat-inner"><rect x="90" y="838" width="900" height="202" rx="44"/></clipPath></defs>'+
  '<rect width="1080" height="1350" fill="url(#base)"/><ellipse cx="540" cy="970" rx="650" ry="390" fill="url(#glow)"/>'+
  photoLayers+
  (d.imageNote&&photo?'<rect x="32" y="'+(previousLayout||headerLayout?35:393)+'" width="285" height="52" rx="19" fill="#03192b" fill-opacity=".92" stroke="#e6bd64" stroke-width="1.6"/>'+text(d.imageNote,174,previousLayout||headerLayout?70:428,25,'#fff4dc','',250):'')+
  accents.join('')+'<path d="M118 512H325M755 512H962" stroke="#ddb251" stroke-width="1.8"/><rect x="340" y="477" width="400" height="71" rx="35" fill="url(#pill)" stroke="#ffe7a2" stroke-width="1.3"/>'+text(d.kicker,540,526,44,'#071d2e','',340)+
  heading+narrativeCallout+(d.metric?'<rect x="86" y="834" width="908" height="210" rx="48" fill="url(#pill)" stroke="#fff0bb" stroke-width="1.6"/><rect x="90" y="838" width="900" height="202" rx="44" fill="url(#stat)"/><path d="M90 838H550L500 939 550 1040H90Z" fill="url(#cream)" clip-path="url(#stat-inner)"/><path d="M550 838L500 939 550 1040" stroke="#a97119" stroke-width="14" fill="none" opacity=".55"/><path d="M552 838L502 939 552 1040" stroke="url(#gold-text)" stroke-width="10" fill="none"/>'+
  labelLines.map((line,i)=>text(line,313,labelY+i*labelStep,labelSize,'#051b2d','',360)).join('')+metrics:'')+
  (narrativeCallout?'':'<path d="M80 1098H125M955 1098H1000" stroke="#d4aa4c" stroke-width="1.6"/>'+summary.lines.map((line,i)=>text(line,540,1111+i*summary.step,summary.size,'#fff2d6','',820)).join(''))+
  goldArchitecture(d.urban)+(d.source?'<rect x="180" y="'+sourceY+'" width="720" height="47" rx="23" fill="url(#cream)" stroke="#f7d88e" stroke-width="1"/>'+text(d.source,540,sourceY+32,sourceSize,'#082039','',680):'')+
  '<rect y="1270" width="1080" height="80" fill="#020e1e"/><path d="M0 1270H1080" stroke="#dcb85f" stroke-width="1.7"/><g transform="translate(230 1310)" fill="none" stroke="#e2bc64" stroke-width="2.2"><circle r="20"/><path d="M-12 0L13 -9 7 11 0 5 -5 9 -3 2Z"/></g><text x="264" y="1321" fill="#fff5e3" font-family="Vazirmatn" font-size="31">@RadinNews</text><path d="M555 1291V1331" stroke="#e2bc64" stroke-width="1.6"/><g transform="translate(602 1310)" fill="none" stroke="#e2bc64" stroke-width="2.1"><circle r="20"/><ellipse rx="8" ry="20"/><path d="M-19 0H19M-16 -9H16M-16 9H16"/></g><text x="636" y="1321" fill="#fff5e3" font-family="Vazirmatn" font-size="31">khabarradin.ir</text>'+(count>1?'<text x="1030" y="1321" text-anchor="end" font-family="Vazirmatn" font-size="22" fill="#dfc78d">'+index+' / '+count+'</text>':'')+logo+'</svg>';
}
