import {normalizeEconomicTemplate} from './economic-template.mjs';
const economicEscape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function economicHeadlineLines(title){
 const clean=String(title||'').replace(/\s+/g,' ').trim();
 if(!clean||clean.length>100)throw new Error('economic_headline_invalid');
 const words=clean.split(' ');if(words.some(w=>w.length>24))throw new Error('economic_headline_word_too_long');
 if(clean.length<=24)return [clean];
 const candidates=[];
 for(let i=1;i<words.length;i++){
  const two=[words.slice(0,i).join(' '),words.slice(i).join(' ')];if(two.every(x=>x.length<=24))candidates.push(two);
 }
 if(!candidates.length)for(let i=1;i<words.length-1;i++)for(let j=i+1;j<words.length;j++){
  const three=[words.slice(0,i).join(' '),words.slice(i,j).join(' '),words.slice(j).join(' ')];if(three.every(x=>x.length<=24))candidates.push(three);
 }
 if(!candidates.length)throw new Error('economic_headline_too_long');
 candidates.sort((a,b)=>(Math.max(...a.map(x=>x.length))-Math.min(...a.map(x=>x.length)))-(Math.max(...b.map(x=>x.length))-Math.min(...b.map(x=>x.length))));
 return candidates[0];
}
export function buildEconomicPosterSvg({title,imageData,brand=null,template=null}){
 if(!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(imageData||'')))throw new Error('economic_source_image_required');
 const lines=economicHeadlineLines(title),color=brand?.primary_color||'#071426',channel=brand?.channel_tag||'@RadinNews';
 if(!/^#[a-f0-9]{6}$/i.test(color)||!/^@[A-Za-z0-9_]{5,32}$/.test(channel))throw new Error('economic_brand_invalid');
 if(template&&!brand){
  const t=normalizeEconomicTemplate(template),height=1130-t.photo_height,photoY=t.photo_position==='top'?120:120+height,titleY=t.photo_position==='top'?120+t.photo_height:120;
  const fontSize=lines.length===1?86:lines.length===2?78:68,step=fontSize+22,y=titleY+height/2-(lines.length-1)*step/2+fontSize*.32;
  const x=t.headline_align==='center'?540:1000,anchor=t.headline_align==='center'?'middle':'end';
  const headerText=parseInt(t.primary.slice(1,3),16)*.299+parseInt(t.primary.slice(3,5),16)*.587+parseInt(t.primary.slice(5,7),16)*.114>150?'#071426':'#FFFFFF';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><defs><clipPath id="news-photo"><rect x="24" y="'+(photoY+16)+'" width="1032" height="'+(t.photo_height-32)+'" rx="'+t.photo_radius+'"/></clipPath></defs><rect width="1080" height="1350" fill="'+t.background+'"/><rect width="1080" height="120" fill="'+t.primary+'"/><text x="1000" y="80" direction="rtl" text-anchor="end" font-family="Vazirmatn" font-size="54" font-weight="800" fill="'+headerText+'">خبر امروز</text><rect y="115" width="1080" height="5" fill="'+t.accent+'"/><image href="'+imageData+'" x="24" y="'+(photoY+16)+'" width="1032" height="'+(t.photo_height-32)+'" preserveAspectRatio="xMidYMid meet" clip-path="url(#news-photo)"/>'+lines.map((line,i)=>'<text x="'+x+'" y="'+(y+i*step)+'" direction="rtl" text-anchor="'+anchor+'" font-family="Vazirmatn" font-size="'+fontSize+'" font-weight="900" fill="'+t.text+'">'+economicEscape(line)+'</text>').join('')+'<rect y="1245" width="1080" height="5" fill="'+t.accent+'"/><rect y="1250" width="1080" height="100" fill="'+t.primary+'"/><text x="50" y="1316" font-family="Vazirmatn" font-size="42" font-weight="800" fill="'+headerText+'">'+economicEscape(channel)+'</text></svg>';
 }
 const fontSize=lines.length===1?88:lines.length===2?80:70,step=fontSize+24;
 const startY=1064-(lines.length-1)*step/2;
 const headline=lines.map((line,i)=>'<text x="1005" y="'+(startY+i*step)+'" direction="rtl" text-anchor="end" font-family="Vazirmatn" font-size="'+fontSize+'" font-weight="900" fill="#071426">'+economicEscape(line)+'</text>').join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><rect width="1080" height="1350" fill="#fff"/><rect width="1080" height="130" fill="'+color+'"/><text x="1000" y="87" direction="rtl" text-anchor="end" font-family="Vazirmatn" font-size="58" font-weight="800" fill="#fff">خبر امروز</text><rect y="125" width="1080" height="5" fill="#D6AA4B"/><rect y="130" width="1080" height="740" fill="#F4F7FC"/><image href="'+imageData+'" x="0" y="130" width="1080" height="740" preserveAspectRatio="xMidYMid meet"/><rect y="870" width="1080" height="380" fill="#fff"/>'+headline+'<rect y="1245" width="1080" height="5" fill="#D6AA4B"/><rect y="1250" width="1080" height="100" fill="'+color+'"/><text x="50" y="1316" font-family="Vazirmatn" font-size="42" font-weight="800" fill="#fff">'+economicEscape(channel)+'</text></svg>';
}
