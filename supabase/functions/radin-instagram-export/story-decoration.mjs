// Fixed 9:16 decoration layer. It never contains text, external assets, or paid calls.
const palette={
 brain:['#16777e','M-25 5q-11-6-3-15-1-11 11-13 9-10 17-2 8-8 17 2 12 2 11 13 8 9-3 15-3 12-15 12-7 0-10-6-3 6-10 6-12 0-15-12ZM0-23V12M-16-13q12 2 10 12m-20 1q8-1 11 6m31-19q-12 2-10 12m20 1q-8-1-11 6'],
 health:['#1b7c73','M-30 2h13l6-12 9 23 10-28 7 17h15'],
 economy:['#973745','M-30 18h60m-53-4V3m12 11V-3m12 17V-9m12 23V-15m12 29V-24M-28-2l14-10 12 3 19-16 11 0'],
 map:['#34699c','M-28 17l3-25 18-7 16 6 18-7-2 26-18 7-16-7-19 7m21-32v24M9-9v25'],
 sports:['#367252','M-16-22h32v10c0 11-8 18-16 18s-16-7-16-18zm0 3h-11v8q2 11 16 11m27-19h11v8q-2 11-16 11M0 6v14m-12 0h24'],
 science:['#5267a0','M-29 3c0-22 58-22 58 0s-58 22-58 0Zm9-20c17-17 58 24 40 40s-58-24-40-40Zm40 0c-17-17-58 24-40 40s58-24 40-40Z'],
 civic:['#655286','M-30-10l30-15 30 15zM-22-5v21M-8-5v21M8-5v21M22-5v21M-29 21h58'],
 culture:['#965841','M-28-18h56v36h-56Zm12-7v50m32-50v50M-6-7l16 7-16 7Z'],
 photo:['#406e83','M-21-19h42l8 9v22l-8 8h-42l-8-8v-22zM11 0a11 11 0 1 1-22 0 11 11 0 1 1 22 0'],
 network:['#397c7a','M-24-11 0 12 23-14M-24-11 23-14M-24-11a5 5 0 1 1 .01 0M0 12a5 5 0 1 1 .01 0M23-14a5 5 0 1 1 .01 0'],
};
export function storyTopic(text,family=''){
 const t=String(text??'').slice(0,600).toLowerCase();
 for(const [re,k] of [[/هورمون|مغز|عصب|brain|hormone|neural/u,'brain'],[/نقشه|جغرافیا|map|geograph/u,'map'],[/اقتصاد|سهام|مالی|بورس|business|stock|econom/u,'economy'],[/ورزش|فوتبال|sport|football/u,'sports'],[/سلامت|پزشک|درمان|health|medical/u,'health'],[/سیاست|مجلس|دولت|انتخابات|politic|election/u,'civic'],[/فناوری|علم|technology|science/u,'science'],[/هنر|فرهنگ|فیلم|cinema|culture/u,'culture']])if(re.test(t))return k;
 return ({map:'map',table:'economy',chart:'economy',photo:'photo',diagram:'network',timeline:'network'})[family]||'network';
}
const defaults=[{x:48,y:38,w:984,h:132},{x:48,y:1730,w:984,h:152}];
function valid(z){return z&&[z.x,z.y,z.w,z.h].every(Number.isFinite)&&z.x>=30&&z.y>=30&&z.w>=95&&z.h>=45&&z.x+z.w<=1050&&z.y+z.h<=1890}
function overlap(a,b){return a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h}
export function storyFooterBand(footerBottom=1710){
 const n=Number(footerBottom);
 if(!Number.isFinite(n))return null;
 const y=Math.max(1640,Math.ceil(n+12)), h=1880-y;
 return h>=64?{x:48,y,w:984,h}:null;
}
const colors={
 brain:['#1b7f86','#40c9bc','#aadbd7','#865cbb','#f8c56d'],
 economy:['#892a4d','#eb8fa1','#ffd2bc','#6265b2','#f6be67'],
 sports:['#226d56','#64cc9b','#bde8a2','#5a67ba','#f7c861'],
 map:['#325990','#73aad9','#c9e6f4','#7968bc','#f9be70'],
 science:['#5556a0','#968dea','#d9d7fe','#2b9ba0','#efac59'],
 health:['#1b7f86','#40c9bc','#aadbd7','#865cbb','#f8c56d'],
 civic:['#5c457b','#aa89cc','#e1cee9','#4f84ad','#ffcc7b'],
 culture:['#864234','#dc9177','#ffd5bd','#a0619f','#f4bd57'],
 photo:['#366e91','#74afd1','#d2ecf6','#8c69bc','#f3bc61'],
 network:['#266d70','#70b8b2','#c6e7dc','#8271b0','#edba72'],
};
function cube(x,y,w,d,h,side,top,right){
 return `<g transform="translate(${x} ${y})"><path d="M0 0 L${w} ${-d} ${w} ${h-d} 0 ${h}Z" fill="${side}"/><path d="M0 0 L${-w} ${-d} ${-w} ${h-d} 0 ${h}Z" fill="${right}"/><path d="M0 ${-2*d} L${w} ${-d} 0 0 ${-w} ${-d}Z" fill="${top}"/></g>`;
}
function isometricScene(topic,wide,dark,mode){
 const [ink,mid,lite,extra,gold]=colors[topic],point=dark?'#e7fffb':ink;
 const symbol=(topic==="brain"&&mode==="header"?palette.network:topic==="brain"&&mode==="footer"?palette.health:palette[topic])[1];
 const plinth=cube(0,27,73,30,17,ink,lite,mid);
 const props=wide?[
   cube(-207,30,41,17,18,ink,lite,mid),cube(-207,9,24,10,19,ink,lite,mid),
   cube(204,37,42,18,17,extra,lite,mid),cube(204,12,25,11,20,extra,lite,mid),
   cube(-321,43,21,9,11,ink,lite,mid),cube(321,43,21,9,11,extra,lite,mid)
 ].join(''):'';
 const trace=wide?`<path d="M-360 40l55-26h42l57-27 53 24 61-28m184 1 59 27 52-20 57 25h39l53 25" stroke="${point}" stroke-width="1.8" opacity=".6" fill="none" stroke-dasharray="4 7"/><g fill="${gold}"><circle cx="-305" cy="14" r="4"/><circle cx="-149" cy="11" r="5"/><circle cx="151" cy="11" r="5"/><circle cx="301" cy="16" r="4"/></g>`:'';
 let extraMarks='';
 if(topic==='economy')extraMarks=`<path d="M-22 8v-16m15 19v-28m15 24v-34m15 23v-37" stroke="${gold}" stroke-width="7" stroke-linecap="round"/>`;
 else if(topic==='brain'||topic==='science')extraMarks=`<g fill="${gold}"><circle cx="-36" cy="-30" r="5"/><circle cx="33" cy="-23" r="4"/><circle cx="14" cy="-48" r="4"/></g><path d="M-39-29l12 10m53-6 13-4m-22-9 0-11" stroke="${gold}" stroke-width="2" fill="none"/>`;
 return trace+props+plinth+cube(0,11,47,19,25,ink,mid,extra)+
 `<path d="M-42-9v-33l42-17 42 17v33L0 8Z" fill="${lite}" fill-opacity=".72" stroke="${point}" stroke-width="1.6"/><path d="M-42-42 0-25 42-42M0-25V8" fill="none" stroke="${point}" stroke-opacity=".35" stroke-width="1.6"/><g transform="translate(0 -20) scale(.79)" fill="none" stroke="${ink}" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"><path d="${symbol}"/></g>`+extraMarks;
}
export function storyDecoration({subject='',family='',zones=defaults,protectedZones=[],dark=false}={}){
 const chosen=storyTopic(subject,family),[ink,mid,lite]=colors[chosen];
 if(!Array.isArray(zones)||zones.length>7||!Array.isArray(protectedZones)||protectedZones.length>32)return '';
 const boxes=zones.filter((z,i)=>valid(z)&&!protectedZones.some(o=>o&&overlap(z,o))&&!zones.slice(0,i).some(o=>valid(o)&&overlap(z,o)));
 return boxes.map((z,i)=>{
   const {x,y,w,h}=z,cx=x+w/2,cy=y+h*.54,wide=w>=550;
   const scale=Math.min((h-12)/134,(w-12)/(wide?790:175),1.45);
   const mode=y<220?"header":y>1700?"footer":"bridge";
   const decoration=isometricScene(chosen,wide,dark,mode),fill=dark?mid:lite;
   return `<g data-radin-story-decoration="${chosen}:${i}" data-layout="isometric" aria-hidden="true"><rect x="${x+2}" y="${y+3}" width="${w-4}" height="${h-6}" rx="${Math.min(31,h/3)}" fill="${fill}" fill-opacity="${dark?.14:.43}"/><path d="M${x+24} ${y+h-12}H${x+w-24}" stroke="${ink}" stroke-opacity=".22" stroke-width="1.5"/><g transform="translate(${cx} ${cy}) scale(${scale})">${decoration}</g></g>`;
 }).join('');
}
export function decorateStorySvg(svg,options={}){
 try{
   if(typeof svg!=='string'||!/<svg\b[^>]*\bviewBox="0 0 1080 1920"/u.test(svg)||!/<\/svg>\s*$/u.test(svg)||svg.includes('data-radin-story-decoration='))return svg;
   const m=storyDecoration(options);return m?svg.replace(/<\/svg>(\s*)$/u,(_,end)=>m+'</svg>'+end):svg;
 }catch{return svg}
}
export function rasterStoryWithDecoration(svg,options,raster){
 const next=decorateStorySvg(svg,options);
 if(next!==svg){
   try{
     const bytes=raster(next);
     if(bytes?.length>=24&&bytes.length<=5000000){
       const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
       if(d.getUint32(16)===1080&&d.getUint32(20)===1920)return bytes;
     }
   }catch{/* Decoration is optional. Recover with exactly the original SVG. */}
 }
 return raster(svg);
}
export function storyBandsFromSvg(svg, {minimumFooterBottom=1690}={}){
 const safeTop={x:48,y:38,w:984,h:132};
 let bottom=minimumFooterBottom, claimedTop=false;
 for(const hit of String(svg??'').matchAll(/<(text|rect|image)\b([^>]{0,1100})>/gu)){
  const [_,kind,attrs]=hit;
  const n=k=>Number(attrs.match(new RegExp('(?:^|\\s)'+k+'="(\\d+(?:\\.\\d+)?)"','u'))?.[1]??NaN);
  const x=n('x'), y=n('y'),w=n('width'),h=n('height');
  if(!Number.isFinite(y))continue;
  if(kind==='text'){
   if(y>=1480)bottom=Math.max(bottom,y+38);
   if(y<191)claimedTop=true;
  }else if(Number.isFinite(h)&&h<=650&&Number.isFinite(w)&&w>=100&&Number.isFinite(x)){
   if(y>=1480)bottom=Math.max(bottom,y+h);
   if(y<170&&y+h>38)claimedTop=true;
  }
 }
 return [...(claimedTop?[]:[safeTop]),storyFooterBand(bottom)].filter(Boolean);
}
