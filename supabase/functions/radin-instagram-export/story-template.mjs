import {decorateStorySvg,rasterStoryWithDecoration,storyBandsFromSvg} from './story-decoration.mjs';
// Full canvas story composition. Summary must be complete and prevalidated.
const esc = value => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const clean = value => String(value || '').replace(/<[^>]*>/g,' ').replace(/https?:\/\/\S+|@[a-z0-9_]+/gi,' ').replace(/\s+/g,' ').trim();
function lines(text, limit) {
  const result=[]; let line='';
  for(const word of text.split(/\s+/)) {
    // Split unbroken input too; never let one token escape the safe area.
    for(const chunk of word.match(new RegExp('.{1,'+limit+'}','gu')) || []) {
      if((line+' '+chunk).trim().length>limit && line){result.push(line);line='';}
      line=(line+' '+chunk).trim();
    }
  }
  if(line)result.push(line);return result;
}
export function storyLayout({title,summary,variant=0}) {
  title=clean(title); if(!title)throw new Error('Story headline is empty');
  if([...title].length>300)throw new Error('Story headline exceeds 300 characters; shorten the headline');
  const maxHeight=variant===1?355:455;
  let size=variant===0?94:86, headline=[];
  for(;size>=26;size-=2){headline=lines(title,Math.floor(900/(size*.54)));if(headline.length*(size+22)<=maxHeight)break;}
  const body=clean(summary);
  let description=lines(body,38);
  if(description.length>3)throw new Error('Story summary must be shortened before rendering; never truncate');
  return {headline,size,description};
}
function storySvg({imageData,title,summary,artData="",variant=0}) {
  if(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageData))throw new Error('Invalid story image');
  if(artData && !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(artData))throw new Error('Invalid story background');
  const {headline,size,description}=storyLayout({title,summary,variant});
  const text=(value,y,font,color,weight=700)=>`<text x="${variant===2?990:540}" y="${y}" text-anchor="${variant===2?'end':'middle'}" direction="rtl" font-family="Vazirmatn" font-size="${font}" font-weight="${weight}" fill="${color}">${esc(value)}</text>`;
  const photoX=variant===1?80:0,photoY=variant===1?320:300,photoWidth=variant===1?920:1080,photoHeight=variant===1?680:820;
  const headlineY=variant===1?1090:1040;
  const dots=Array.from({length:230},(_,i)=>{const a=i*2.39996,r=Math.sqrt(i/230);return `<circle cx="${240+420*r*Math.cos(a)}" cy="${1640+220*r*Math.sin(a)}" r="2"/>`;}).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
  <linearGradient id="fade" x2="0" y2="1"><stop stop-color="#071426" stop-opacity="0"/><stop offset=".63" stop-color="#071426" stop-opacity=".05"/><stop offset="1" stop-color="#071426"/></linearGradient>
  <linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="0" x2="1080"><stop stop-color="#D6AA4B" stop-opacity="0"/><stop offset=".5" stop-color="#ffce67"/><stop offset="1" stop-color="#D6AA4B" stop-opacity="0"/></linearGradient>
  <radialGradient id="blue"><stop stop-color="#0047BB" stop-opacity=".38"/><stop offset="1" stop-color="#071426" stop-opacity="0"/></radialGradient>
  <linearGradient id="top" x2="0" y2="1"><stop stop-color="#071426" stop-opacity=".65"/><stop offset="1" stop-color="#071426" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="1080" height="1920" fill="#071426"/>
  ${artData?`<image href="${artData}" y="300" width="1080" height="1620" preserveAspectRatio="xMidYMid slice"/><rect y="1000" width="1080" height="920" fill="#071426" opacity=".72"/>`:''}
  ${variant===1?'<rect x="72" y="312" width="936" height="696" rx="24" fill="none" stroke="#D6AA4B" stroke-width="3"/>':''}
  <image href="${imageData}" x="${photoX}" y="${photoY}" width="${photoWidth}" height="${photoHeight}" preserveAspectRatio="xMidYMin slice"/>
  <rect x="${photoX}" y="${photoY}" width="${photoWidth}" height="${photoHeight}" fill="url(#fade)"/>
  <rect width="1080" height="300" fill="#071426"/>
  <ellipse cx="480" cy="1560" rx="830" ry="600" fill="url(#blue)"/>
  <path d="M690 280 H1000" stroke="url(#gold)" stroke-width="3"/>
  <text x="1000" y="250" text-anchor="end" direction="rtl" font-family="Vazirmatn" font-size="52" font-weight="700" fill="#FFFFFF">خبر امروز</text>
  ${variant===2?'<rect x="40" y="960" width="1000" height="480" rx="28" fill="#071426" fill-opacity=".86"/><path d="M1020 1000 V1390" stroke="#D6AA4B" stroke-width="5"/>':''}
  ${headline.map((line,i)=>text(line,headlineY+i*(size+22),size,i===0?'#D6AA4B':'#FFFFFF',900)).join('')}
  ${description.map((line,i)=>text(line,1510+i*62,44,'#e8eef8',400)).join('')}
  <g fill="#2789e9" opacity=".3">${dots}</g><g stroke="#2789e9" fill="none" opacity=".16"><ellipse cx="240" cy="1640" rx="420" ry="220"/><ellipse cx="240" cy="1640" rx="220" ry="220"/><ellipse cx="240" cy="1640" rx="80" ry="220"/><ellipse cx="240" cy="1640" rx="420" ry="80"/></g>
  <path d="M-100 1730 Q690 1740 1080 1370" fill="none" stroke="url(#gold)" stroke-width="2"/>
  <path d="M130 1718 H340 M740 1718 H950" stroke="url(#gold)" stroke-width="3"/>
  <text x="540" y="1735" text-anchor="middle" font-family="Vazirmatn" font-size="49" font-weight="700" fill="#D6AA4B">@RadinNews</text>
  </svg>`;
}

function decorationOptions(svg,{title,summary}){
  return {subject:title+" "+summary,dark:true,zones:storyBandsFromSvg(svg)};
}

export function buildStorySvg(input){
  const svg=storySvg(input);
  return decorateStorySvg(svg,decorationOptions(svg,input));
}

export function renderStoryPng(input,raster){
  const svg=storySvg(input);
  return rasterStoryWithDecoration(svg,decorationOptions(svg,input),raster);
}
