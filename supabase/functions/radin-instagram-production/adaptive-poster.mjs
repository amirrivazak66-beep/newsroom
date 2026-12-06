import {resolveVisualFamily} from './visual-family.mjs';
function motif(theme){
 const stroke=theme.color;
 const common=' fill="none" stroke="'+stroke+'" stroke-opacity=".12" stroke-width="2"';
 if(theme.motif==='columns')return [94,133,946,985].map(x=>'<path d="M'+x+' 173V1192"'+common+'/>').join('');
 if(theme.motif==='circles')return [90,146,209,272].map(r=>'<circle cx="945" cy="1056" r="'+r+'"'+common+'/>').join('');
 if(theme.motif==='field')return '<g'+common+'><path d="M58 166H1022V1168H58ZM540 166V1168"/><circle cx="540" cy="667" r="217"/><path d="M58 443H251V891H58M1022 443H829V891H1022"/></g>';
 if(theme.motif==='grid')return Array.from({length:18},(_,i)=>'<path d="M'+(26+i*59)+' 145V1180"'+common+'/>').join('');
 return Array.from({length:7},(_,i)=>'<path d="M0 '+(1070+i*14)+'Q355 '+(910+i*18)+' 640 '+(1090+i*12)+'T1080 '+(1140+i*11)+'"'+common+'/>').join('');
}
export function adaptiveLayout(theme,hasPanel){
 if(!hasPanel)return 'brief';
 if(theme.route==='interval'||theme.route==='bars'||theme.route==='ordered-periods'||theme.route==='table')return 'data-first';
 if(theme.route==='scoreboard')return 'headline-score';
 return 'headline-first';
}
function safeFit(fitText,value,options,widthPx,maxLines){
 const chars=String(value||'').trim().split(/\s+/);
 for(let length=chars.length;length>=1;length--){
  const s=chars.slice(0,length).join(' ')+(length===chars.length?'':'…');
  try{
   const block=fitText(s,options);if(block.lines.length>maxLines)continue;
   const estimated=Math.max(1,...block.lines.map(line=>Array.from(line).length))*.78;
   const size=Math.max(12,Math.min(block.size,Math.floor(widthPx/estimated)));
   return {...block,size,step:Math.ceil(size*options.spacing)};
  }catch(e){if(!['poster_text_does_not_fit','poster_word_too_long'].includes(e.message))throw e;}
 }
 return {lines:[],size:24,step:29};
}
export function buildAdaptivePoster({graphic,display,logoData,panel,photo,text,fitText}){
 const theme=resolveVisualFamily(graphic);if(!theme)return '';
 const visual=panel||photo||'',layout=adaptiveLayout(theme,Boolean(visual)),first=layout==='data-first';
 const isBrief=layout==='brief';
 const title=safeFit(fitText,display.headline,{max:72,min:38,width:19,height:208,spacing:1.16},930,3);
 const count=title.lines.length,base=first?747:isBrief?434:230;
 const minY=base+(3-count)*13;
 const titleMarkup=title.lines.length?'<g data-part="headline" clip-path="url(#editorial-title)">'+
  title.lines.map((s,i)=>text(s,540,minY+i*title.step,title.size,i===count-1&&count>1?theme.color:'#fff4df')).join('')+'</g>':'';
 const panelMarkup=visual?'<g transform="translate(40 '+(first?121:419)+') scale(1.22)">'+visual+'</g>':'';
 const summary=safeFit(fitText,display.summary,{max:35,min:22,width:35,height:86,spacing:1.22},852,2);
 const summaryCenter=isBrief?948:1092;
 const note=summary.lines.length?'<rect x="76" y="'+(summaryCenter-75)+'" width="928" height="164" rx="32" fill="'+theme.panel+'" stroke="'+theme.color+'" stroke-opacity=".58"/>'+
  text('جمع‌بندی',540,summaryCenter-26,25,theme.color)+'<g clip-path="url(#editorial-note)">'+summary.lines.map((s,i)=>text(s,540,summaryCenter+22+i*summary.step,summary.size,'#f8f2e7')).join('')+'</g>':'';
 const badge=safeFit(fitText,display.kicker,{max:27,min:18,width:22,height:48,spacing:1.1},350,1),kicker=badge.lines[0]||'خبر روز';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" data-topic="'+theme.topic+'" data-layout="'+layout+'"><defs>'+
   '<linearGradient id="topic-bg" x2="0" y2="1"><stop stop-color="'+theme.bg+'"/><stop offset="1" stop-color="'+theme.shade+'"/></linearGradient>'+
   '<clipPath id="editorial-title"><rect x="64" y="'+(base-82)+'" width="952" height="271"/></clipPath>'+
   '<clipPath id="editorial-note"><rect x="94" y="'+(summaryCenter-16)+'" width="892" height="99"/></clipPath></defs>'+
   '<rect width="1080" height="1350" fill="url(#topic-bg)"/>'+motif(theme)+
   '<image x="859" y="38" width="161" height="125" preserveAspectRatio="xMidYMid meet" href="'+logoData+'"/>'+
   '<g data-part="topic"><rect x="341" y="72" width="398" height="54" rx="27" fill="'+theme.panel+'" stroke="'+theme.color+'" stroke-opacity=".68"/>'+text(kicker,540,108,badge.size,theme.color)+'</g>'+
   titleMarkup+panelMarkup+note+
   '<rect y="1270" width="1080" height="80" fill="'+theme.shade+'"/><path d="M0 1270H1080" stroke="'+theme.color+'" stroke-opacity=".75"/>'+
   '<text x="298" y="1320" fill="#fff3de" font-family="Vazirmatn" text-anchor="middle" font-size="31">@RadinNews</text><path d="M540 1291V1334" stroke="'+theme.color+'"/>'+
   '<text x="772" y="1320" fill="#fff3de" font-family="Vazirmatn" text-anchor="middle" font-size="31">khabarradin.ir</text></svg>';
}
