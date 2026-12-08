const finite=Number.isFinite;
export function validateIntervals(chart){
 if(!chart||!finite(chart.min)||!finite(chart.max)||chart.max<=chart.min||
    !Array.isArray(chart.ticks)||chart.ticks.length<2||chart.ticks.some((x,i)=>!finite(x)||x<chart.min||x>chart.max||(i>0&&x<=chart.ticks[i-1]))||
    !Array.isArray(chart.rows)||!chart.rows.length||chart.rows.length>18||
    chart.rows.some(r=>typeof r.label!=='string'||!r.label.trim()||r.label.length>60||!finite(r.start)||!finite(r.end)||r.start<chart.min||r.end>chart.max||r.start>r.end))
  throw Error('poster_interval_unverified');
 return chart;
}
export function traceVerticalIntervals({anchors,segments,ceiling}){
 if(!Array.isArray(anchors)||anchors.length<2||anchors.some(([age,y],i)=>!finite(age)||!finite(y)||(i>0&&(age<=anchors[i-1][0]||y>=anchors[i-1][1])))||!Array.isArray(segments)||!finite(ceiling)||ceiling<anchors.at(-1)[0])throw Error('poster_interval_calibration_invalid');
 const first=anchors[0][0];
 const ageAt=y=>{
  if(!finite(y)||y>anchors[0][1]+3)throw Error('poster_interval_calibration_invalid');
  if(y>=anchors[0][1])return first;
  let k=1;while(k<anchors.length-1&&y<anchors[k][1])k++;
  const [a,y0]=anchors[k-1],[b,y1]=anchors[k];
  const value=a+(y0-y)/(y0-y1)*(b-a);
  if(value>ceiling+0.2)throw Error('poster_interval_calibration_invalid');
  return Math.min(ceiling,value);
 };
 return validateIntervals({min:first,max:ceiling,ticks:anchors.map(x=>x[0]),precision:'visually-traced',rows:segments.map(({label,startY,endY,group})=>({label,group,start:ageAt(startY),end:ageAt(endY)}))});
}
const fa=s=>String(s).replace(/[0-9]/g,k=>'۰۱۲۳۴۵۶۷۸۹'[+k]);
export function drawIntervalChart(chart,text,{axisLabel='سن شما (سال)',x=102,width=580,labelX=876,top=418,rowGap=44}={}){
 validateIntervals(chart);
 const pixel=v=>x+(v-chart.min)*width/(chart.max-chart.min),bottom=top+chart.rows.length*rowGap;
 const sets={family:'#9de7cc',friend:'#f2ce89',affective:'#f2b4c1',work:'#aad1f2',self:'#fff1d1'};
 const ticks=chart.ticks.map(v=>'<path d="M'+pixel(v)+' '+(top-9)+'V'+bottom+'" stroke="#baddd0" stroke-opacity=".27"/>'+text(fa(v),pixel(v),top-21,20,'#d7e8d8')).join('');
 const rows=chart.rows.map((r,i)=>{
  const y=top+rowGap*(i+.58),x1=pixel(r.start),x2=pixel(r.end),color=sets[r.group]||'#afd7d2';
  return '<path d="M'+x+' '+y+'H'+(x+width)+'" stroke="#90b6b5" stroke-opacity=".13"/>'+
   '<path d="M'+x1+' '+y+'H'+x2+'" stroke="'+color+'" stroke-width="'+(r.group==='self'?7:5)+'" stroke-linecap="round"/>'+
   '<circle cx="'+x2+'" cy="'+y+'" r="7" fill="#16343f" stroke="'+color+'" stroke-width="3"/>'+
   text(r.label,labelX,y+7,Math.min(23,Math.floor(263/Math.max(1,r.label.length)/.69)),r.group==='self'?color:'#f5efdf');
 }).join('');
 return '<g data-layer="editorial-intervals">'+text(axisLabel,x+width/2,top-59,25,'#d8ead6')+ticks+rows+'</g>';
}
const numericDigits=s=>String(s).replace(/[۰-۹٠-٩]/g,d=>'0123456789'['۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(d)%10]).replace(/٫/g,'.');
export function intervalsFromVerifiedRows(g){
 if(g?.narrative!=='interval'||!g.unit?.trim()||!Array.isArray(g.rows)||g.rows.length<2)return null;
 const rows=g.rows.map(r=>{
  if(!Number.isInteger(r.source_index)||typeof r.evidence!=='string')return null;
  const m=numericDigits(r.value).trim().match(/^(\d+(?:\.\d+)?)\s*(?:تا|–|—)\s*(\d+(?:\.\d+)?)$/u);
  return m?{label:r.label,start:Number(m[1]),end:Number(m[2]),group:'observed'}:null;
 });
 if(rows.some(r=>!r||!finite(r.start)||!finite(r.end)||r.start>r.end))return null;
 const min=Math.min(...rows.map(r=>r.start)),max=Math.max(...rows.map(r=>r.end));
 if(max<=min)return null;
 const step=(max-min)/4,ticks=Array.from({length:5},(_,i)=>i===4?max:Number((min+i*step).toFixed(3)));
 try{return validateIntervals({min,max,ticks,precision:'explicit',rows});}catch{return null;}
}
