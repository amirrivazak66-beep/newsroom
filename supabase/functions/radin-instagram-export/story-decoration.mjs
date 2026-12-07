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
const defaults=[{x:50,y:38,w:980,h:123},{x:50,y:1764,w:980,h:118}];
function valid(z){return z&&[z.x,z.y,z.w,z.h].every(Number.isFinite)&&z.x>=30&&z.y>=30&&z.w>=95&&z.h>=45&&z.x+z.w<=1050&&z.y+z.h<=1890}
function overlap(a,b){return a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h}
export function storyDecoration({subject='',family='',zones=defaults,protectedZones=[],dark=false}={}){
 const chosen=storyTopic(subject,family),[ink,path]=palette[chosen];
 if(!Array.isArray(zones)||zones.length>7||!Array.isArray(protectedZones)||protectedZones.length>32)return '';
 const boxes=zones.filter((z,i)=>valid(z)&&!protectedZones.some(o=>o&&overlap(z,o))&&!zones.slice(0,i).some(o=>valid(o)&&overlap(z,o)));
 return boxes.map((z,i)=>{
   const {x,y,w,h}=z,cx=x+w/2,cy=y+h/2,k=Math.min(h/63,w/100,1.40),r=31*k,c=dark?'#8ed9dd':ink;
   const complement=chosen==='brain'?(z.y>1500?palette.health[1]:palette.network[1]):({
     economy:'M-24-15h48v30h-48zm0 10h48m-48 10h48m-16-20v30m16-30v30',
     map:'M0 22S-17 1-17-8a17 17 0 1 1 34 0c0 9-17 30-17 30Zm6-30a6 6 0 1 1-12 0 6 6 0 1 1 12 0',
   })[chosen]||palette.network[1];
   const symbol=i===0||chosen==='network'?path:complement;
   const rays=w>260?`<path d="M${x+16},${cy+12} Q${cx-w*.25},${y+8} ${cx-r-12},${cy} M${cx+r+12},${cy} Q${cx+w*.25},${y+8} ${x+w-16},${cy+12}" fill="none" stroke="${c}" stroke-opacity=".42" stroke-width="2"/><path d="M${x+25},${cy+22} H${cx-r-36} M${cx+r+36},${cy+22} H${x+w-25}" stroke="${c}" stroke-opacity=".23" stroke-width="2" stroke-dasharray="4 10"/>`:'';
   return `<g data-radin-story-decoration="${chosen}:${i}" aria-hidden="true"><rect x="${x+2}" y="${y+3}" width="${w-4}" height="${h-6}" rx="${Math.min(31,h/3)}" fill="${c}" fill-opacity="${dark?.065:.095}"/>${rays}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}" fill-opacity=".09" stroke="${c}" stroke-opacity=".26"/><g transform="translate(${cx} ${cy}) scale(${k*.77})" fill="none" stroke="${c}" stroke-opacity=".88" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"><path d="${symbol}"/></g></g>`;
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
