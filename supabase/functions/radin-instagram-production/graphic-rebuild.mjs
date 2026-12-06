import {NARRATIVES,TOPICS,renderVisualFamily} from './visual-family.mjs';
const faDigits=s=>String(s).replace(/[0-9٠-٩]/g,c=>'۰۱۲۳۴۵۶۷۸۹'['0123456789٠١٢٣٤٥٦٧٨٩'.indexOf(c)%10]);
const comparable=s=>faDigits(String(s).normalize('NFKC')).toLowerCase().replace(/ك/g,'ک').replace(/[يى]/g,'ی').replace(/[\u200c\u200d]/g,'').replace(/\s+/g,' ').trim();
const measured=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.length<=max&&!/[\x00-\x1f<>\u202a-\u202e\u2066-\u2069]/u.test(s);
export const GRAPHIC_REBUILD_SCHEMA={type:'object',additionalProperties:false,required:['kind','narrative','topic','title','unit','rows'],properties:{kind:{type:'string',enum:['none','table','graphic']},narrative:{type:'string',enum:[...NARRATIVES]},topic:{type:'string',enum:[...TOPICS]},title:{type:'string',maxLength:44},unit:{type:'string',maxLength:52},rows:{type:'array',maxItems:10,items:{type:'object',additionalProperties:false,required:['label','value','source_index','evidence'],properties:{label:{type:'string',maxLength:34},value:{type:'string',maxLength:26},source_index:{type:'integer'},evidence:{type:'string',maxLength:180}}}}}};
const containsGraphicTerm=(line,term)=>{
 for(let i=line.indexOf(term);i>=0;i=line.indexOf(term,i+1)){
  const end=i+term.length,before=line[i-1]||'',after=line[end]||'';
  if(/[\p{L}\p{N}]/u.test(before)&&/^[\p{L}\p{N}]/u.test(term))continue;
  if(/[\p{L}\p{N}]/u.test(after)&&/[\p{L}\p{N}]$/u.test(term))continue;
  if(/^[-+۰-۹.,٫٬٪]+$/.test(term)&&((/[.,٫٬]/.test(before)&&/[۰-۹]/.test(line[i-2]||''))||(/[.,٫٬]/.test(after)&&/[۰-۹]/.test(line[end+1]||''))))continue;
  return true;
 }
 return false;
};
export function validateGraphicRebuild(p,slide,allSlides){
 const g=p.graphic;
 if(g===undefined)return; // Existing receipts remain renderable.
 if(!g||!['none','table','graphic'].includes(g.kind)||!measured(g.title,0,44)||!measured(g.unit,0,52)||!Array.isArray(g.rows))throw Error('poster_graphic_invalid');
 if((g.narrative!==undefined&&!NARRATIVES.includes(g.narrative))||(g.topic!==undefined&&!TOPICS.includes(g.topic)))throw Error('poster_graphic_invalid');
 if(g.kind==='none'){if(g.rows.length||g.title||g.unit)throw Error('poster_graphic_invalid');return;}
 if(p.photo_usable!==false||!g.title.trim()||!g.rows.length||g.rows.length>(g.kind==='graphic'&&g.narrative!=='map'?6:10))throw Error('poster_graphic_invalid');
 const labels=new Set();

 for(const row of g.rows){
  if(!row||!measured(row.label,1,34)||!measured(row.value,g.kind==='table'?1:0,26))throw Error('poster_graphic_invalid');
  const label=comparable(row.label),value=comparable(row.value);
  const cross=row.source_index!==undefined||row.evidence!==undefined;
  if((g.narrative!==undefined||g.topic!==undefined)&&!cross)throw Error('poster_graphic_not_in_source');
  let lines=String(slide?.text||'').split(/[\r\n]+/).map(comparable);
  if(cross){
   const evidenceSlide=Number.isInteger(row.source_index)&&row.source_index>0?allSlides?.[row.source_index-1]:null;
   if(!evidenceSlide||evidenceSlide.index!==row.source_index||evidenceSlide.unreadable!==false||!measured(row.evidence,2,180))throw Error('poster_graphic_not_in_source');
   const exact=comparable(row.evidence);
   if(!String(evidenceSlide.text).split(/[\r\n]+/).map(comparable).some(line=>line.includes(exact)))throw Error('poster_graphic_not_in_source');
   // A numeric graphic needs the advertised unit in the same cited line, not merely elsewhere in the album.
   if(g.unit&&/^[-+۰-۹.,٫٬٪]+$/.test(value)&&!containsGraphicTerm(exact,comparable(g.unit)))throw Error('poster_graphic_not_in_source');
   lines=[exact];
  }
  if(labels.has(label)||!lines.some(line=>containsGraphicTerm(line,label)&&(!value||containsGraphicTerm(line,value))))throw Error('poster_graphic_not_in_source');
  labels.add(label);
 }
}
const emptyGraphic=()=>({kind:'none',title:'',unit:'',rows:[]});
// Graphic validation must never turn a recoverable model formatting problem into a lost album.
// Keep only source-checked pairs; qualitative lists can use verbatim lines, never guessed pairings.
export function repairGraphicRebuild(p,slide,allSlides){
 try{validateGraphicRebuild(p,slide,allSlides);return p;}catch(e){if(!['poster_graphic_invalid','poster_graphic_not_in_source'].includes(e.message))throw e;}
 const g=p.graphic,clean={...p,photo_usable:false,graphic:{...emptyGraphic(),...(NARRATIVES.includes(g?.narrative)&&TOPICS.includes(g?.topic)?{narrative:g.narrative,topic:g.topic}:{})}};
 if(!g||!Array.isArray(g.rows)||!['table','graphic'].includes(g.kind)||slide?.unreadable!==false)return clean;
 const candidate={...g,...(g.narrative===undefined&&g.topic===undefined?{}:{narrative:NARRATIVES.includes(g.narrative)?g.narrative:'digest',topic:TOPICS.includes(g.topic)?g.topic:'general'}),title:measured(g.title,1,44)&&g.title.trim()?g.title:'گزیدهٔ اسلاید',unit:measured(g.unit,0,52)?g.unit:'',rows:[]};
 const seen=new Set();
 for(const row of g.rows.slice(0,10)){
  try{
   validateGraphicRebuild({...clean,graphic:{...candidate,rows:[row]}},slide,allSlides);
   const id=comparable(row.label);
   if(!seen.has(id)){seen.add(id);candidate.rows.push(row.source_index===undefined?{label:row.label,value:row.value}:{label:row.label,value:row.value,source_index:row.source_index,evidence:row.evidence});}
  }catch(e){if(!['poster_graphic_invalid','poster_graphic_not_in_source'].includes(e.message))throw e;}
 }
 if(candidate.rows.length){candidate.rows=candidate.rows.slice(0,g.kind==='graphic'?6:10);return {...clean,graphic:candidate};}
 // Do not turn a broken numeric table into a new association or display loose numbers.
 if(g.narrative!==undefined||g.topic!==undefined)return clean;
 if(g.kind==='table'&&g.rows.some(row=>/[\p{N}]/u.test(String(row?.value??''))))return clean;
 const lines=String(slide.text).split(/[\r\n]+/).map(x=>x.trim().replace(/[:：]+$/u,'')).filter(x=>measured(x,2,34));
 const source=new Map(lines.map(x=>[comparable(x),x]));
 const keys=new Set();
 for(const row of g.rows.slice(0,10))for(const field of ['value','label']){
  const k=comparable(row?.[field]??'');
  if(source.has(k)&&/\p{L}/u.test(k))keys.add(k);
 }
 const rows=[...source].filter(([key])=>keys.has(key)).slice(0,6).map(([,label])=>({label,value:''}));
 if(!rows.length)return clean;
 const repaired={...clean,graphic:{kind:'graphic',title:'گزیدهٔ اسلاید',unit:'',rows}};
 validateGraphicRebuild(repaired,slide);
 return repaired;
}
export const hasGraphicRebuild=p=>['table','graphic'].includes(p.graphic?.kind)&&p.graphic.rows?.length>0;
export function rebuildSourceGraphic(g,text){
 const themed=renderVisualFamily(g,text);if(themed)return themed;
 const table=g.kind==='table',count=g.rows.length,cols=table?Math.min(5,Math.ceil(count/2)):Math.min(count,2),nrows=Math.ceil(count/cols);
 const panelX=34,panelY=45,panelW=751,panelH=398,innerX=47,innerW=715,gap=11;
 const idealW=(innerW-(cols-1)*gap)/cols,cellW=Math.min(idealW,table?225:348);
 const cellH=table?(nrows>1?130:156):Math.min(125,(274-(nrows-1)*10)/nrows);
 const listTop=Math.floor(131+(271-(nrows*cellH+(nrows-1)*10))/2);
 const digitsAndText=s=>faDigits(s.trim());
 const labelLines=(s,width)=>{const words=digitsAndText(s).split(/\s+/),lines=[''];for(const word of words){const k=lines.length-1, joined=lines[k]?lines[k]+' '+word:word;if(lines[k]&&Array.from(joined).length>width&&lines.length<2)lines.push(word);else lines[k]=joined;}return lines;};
 const fitted=(s,cap,w)=>Math.max(5,Math.min(cap,Math.floor(w/(Math.max(1,Array.from(s).length)*.78))));
 const cards=g.rows.map((row,i)=>{
  const rowNo=Math.floor(i/cols),slot=i%cols,itemsInRow=Math.min(cols,count-rowNo*cols);
  const x=innerX+(innerW-(itemsInRow*cellW+(itemsInRow-1)*gap))/2+(itemsInRow-1-slot)*(cellW+gap),y=listTop+rowNo*(cellH+10),first=table&&i===0;
  const cx=x+cellW/2,value=digitsAndText(row.value),label=labelLines(row.label,Math.max(10,Math.floor(cellW/14)));
  const labelBase=y+(table?37:30)+(value?0:cellH*.17)-(label.length-1)*11;
  return '<rect x="'+x+'" y="'+y+'" width="'+cellW+'" height="'+cellH+'" rx="18" fill="'+(first?'url(#market-gold)':'#163149')+'" stroke="'+(first?'#f8dd93':'#4e5860')+'" stroke-width="'+(first?1.7:1)+'"/>'+
   label.map((s,k)=>text(s,cx,labelBase+k*22,fitted(s,26,cellW-14),first?'#0c2032':'#fff3d4')).join('')+
   (value?text(value,cx,y+cellH*(table?.69:.79),fitted(value,table?42:25,cellW-14),first?'#0c2032':'#edc764','direction="'+(/^[-+۰-۹.,٫٬٪]+$/.test(value)?'ltr':'rtl')+'"'):'')+
   (table?'<path d="M'+(cx-20)+' '+(y+107)+'h40" stroke="'+(first?'#715421':'#806b40')+'" stroke-width="1"/>':'');
 }).join('');
 const title=digitsAndText(g.title),unit=digitsAndText(g.unit);
 return '<g data-layer="rebuilt-'+g.kind+'"><defs><linearGradient id="market-gold" x2="0" y2="1"><stop stop-color="#f8dfa2"/><stop offset="1" stop-color="#bf8e38"/></linearGradient></defs>'+
 '<rect x="'+panelX+'" y="'+panelY+'" width="'+panelW+'" height="'+panelH+'" rx="27" fill="#0b243a" fill-opacity=".92" stroke="#8a774c" stroke-width="1.3"/>'+
 text(title,405,101,fitted(title,33,680),'#fff3d4')+cards+
 (unit?text(unit,405,428,fitted(unit,21,680),'#e1c98d'):'')+'</g>';
}
