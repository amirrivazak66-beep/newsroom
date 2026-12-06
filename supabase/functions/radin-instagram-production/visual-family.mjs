export const NARRATIVES=Object.freeze(['guide','comparison','trend','notice','digest']);
export const TOPICS=Object.freeze(['career','economy','health','technology','culture','logistics','general']);
const styles=Object.freeze({
 career:{color:'#95dec2',icon:'M-16 13h8v-9h8v-9h8v-9h8'},
 economy:{color:'#f0ca80',icon:'M-15 12V3m10 9V-5m10 17V-1m10 13V-14'},
 health:{color:'#efb7b7',icon:'M-15 0h8l4-9 5 17 4-8h9'},
 technology:{color:'#a7c7f5',icon:'M-10-10h20v20h-20zm5-5v5m10-5v5m-10 20v5m10-5v5m-20-20h5m-5 10h5m20-10h5m-5 10h5'},
 culture:{color:'#edc4a0',icon:'M0 11q-7-8-16-5v-17q9-3 16 5 7-8 16-5V6Q7 3 0 11zm0 0V-6'},
 logistics:{color:'#b3d5ed',icon:'M-14-10H7v20h-21zm21 6h6l5 8v6H7m-17 1a3 3 0 1 0 6 0m15 0a3 3 0 1 0 6 0'},
 general:{color:'#e4c28a',icon:'M-13 12h26M-13 0h26M-13-12h26'},
});
const fa=s=>String(s).replace(/[0-9]/g,k=>'۰۱۲۳۴۵۶۷۸۹'[+k]);
const latin=s=>String(s).replace(/[۰-۹٠-٩]/g,k=>'0123456789'['۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(k)%10]);
const number=s=>{const x=latin(s).trim().replace('٫','.');return /^[0-9]+(?:\.[0-9]+)?$/.test(x)?Number(x):NaN};
export function resolveVisualFamily(g){
 if(!g||!NARRATIVES.includes(g.narrative)||!TOPICS.includes(g.topic))return null;
 const n=Array.isArray(g.rows)?g.rows.length:0;
 const numbers=g.rows?.map(r=>number(r.value))??[];
 const numeric=n>=2&&Boolean(g.unit?.trim())&&numbers.every(Number.isFinite)&&numbers.some(v=>v>0);
 const route=g.narrative==='comparison'&&numeric&&n<=6?'bars'
  :g.narrative==='trend'&&numeric&&n<=6&&g.rows.every(r=>/[0-9۰-۹٠-٩]/u.test(r.label))?'ordered-periods'
  :g.narrative==='guide'?'steps':g.narrative==='notice'?'notice'
  :g.narrative==='digest'?'digest':'table';
 return {route,...styles[g.topic]};
}
export function renderVisualFamily(g,text){
 const f=resolveVisualFamily(g);
 if(!f||f.route==='table'||g.rows.length>6)return '';
 const {route,color,icon}=f;
 const safe=(s,max,w)=>Math.max(14,Math.min(max,Math.floor(w/(Math.max(1,Array.from(s).length)*.78))));
 const label=s=>fa(s.trim());
 const mark=(x,y)=>'<path d="'+icon+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="translate('+x+' '+y+')"/>';
 const n=g.rows.length,top=125,space=Math.min(67,Math.floor(275/n));
 const max=Math.max(...g.rows.map(r=>number(r.value)),1);
 const rows=g.rows.map((r,i)=>{
  const y=top+i*space,l=label(r.label),v=label(r.value);
  const title=text(l,route==='bars'?624:589,y+space*.61,safe(l,25,route==='bars'?236:293),'#fff3d4');
  const value=text(v,route==='bars'?147:200,y+space*.61,safe(v,25,route==='bars'?146:250),color);
  const desc=route==='bars'?'<rect x="235" y="'+(y+space*.34)+'" width="247" height="13" rx="6" fill="#223f53"/><rect x="235" y="'+(y+space*.34)+'" width="'+(number(r.value)*247/max)+'" height="13" rx="6" fill="'+color+'"/>':'';
  return '<rect x="57" y="'+y+'" width="702" height="'+(space-7)+'" rx="13" fill="'+(i%2?'#122c40':'#183449')+'"/>'+title+value+desc+
   (route==='steps'||route==='ordered-periods'?'<circle cx="729" cy="'+(y+space*.46)+'" r="4" fill="'+color+'"/>':'');
 }).join('');
 const title=label(g.title),unit=label(g.unit);
 const heads=mark(724,86)+text(title,396,98,safe(title,32,590),'#fff3d4');
 const notice=route==='notice'?g.rows.map((r,i)=>{
  const y=147+i*Math.min(64,Math.floor(243/g.rows.length)),key=label(r.label),value=label(r.value);
  return '<path d="M92 '+(y+17)+'H728" stroke="'+color+'" stroke-opacity=".33"/>'+
   text(key,610,y,safe(key,24,235),color)+text(value,271,y,safe(value,29,400),'#fff3d4');
 }).join(''):'';
 const digest=route==='digest'&&n<=4?g.rows.map((r,i)=>{
  const x=65+(1-i%2)*354,y=141+Math.floor(i/2)*126,key=label(r.label),value=label(r.value);
  return '<rect x="'+x+'" y="'+y+'" width="338" height="112" rx="18" fill="#163347" stroke="'+color+'" stroke-opacity=".35"/>'+
   text(key,x+169,y+(value?43:67),safe(key,27,305),color)+(value?text(value,x+169,y+84,safe(value,23,305),'#fff3d4'):'');
 }).join(''):'';
 return '<g data-layer="editorial-'+route+'"><rect x="34" y="45" width="751" height="398" rx="27" fill="#0b243a" stroke="'+color+'" stroke-opacity=".62"/>'+
  heads+(notice||digest||rows)+
  (route==='steps'||route==='ordered-periods'?'<path d="M729 '+(top+space*.46)+'V'+(top+(n-1)*space+space*.46)+'" stroke="'+color+'" stroke-opacity=".54" stroke-width="1"/>':'')+
  (unit?text(unit,405,429,safe(unit,20,660),'#d9c99c'):'')+'</g>';
}
