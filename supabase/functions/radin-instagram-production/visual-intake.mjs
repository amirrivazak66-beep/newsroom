import {MATERIAL_READING_GUIDANCE} from './reference-material.mjs';
// Visual observations are not approvals. Receipts are bound to media bytes and source revision.
export const INTAKE_VERSION="radin-visual-intake-v1";
export const VISUAL_LAYOUTS=["freeform","portrait-cutout","material-collage","numbered-grid","axes-bars","axes-lines","segmented-fan","proportional-ring","region-map","data-table","connected-nodes","ordered-stages","text-hierarchy","multiple","unknown"];
const L=new Set(VISUAL_LAYOUTS);
const roles=["subject","label","shape","legend","axis","data-grid","section","background","link"];
const ROB=new Set(roles);
const form=["photo","silhouette","organic","grid","rectangle","line","arc","circle","path","text","other"];
const FM=new Set(form);
const modes=["photo","text","illustrated_list","table","chart","diagram","map","timeline","mixed","unknown"];
const byLayout=Object.freeze({
 freeform:["photo","photo"],"portrait-cutout":["cutout","figure-cutout"],"material-collage":["collage","material-collage"],
 "numbered-grid":["diagram","illustrated-grid"],"axes-bars":["chart","bars"],"axes-lines":["chart","lines"],
 "segmented-fan":["chart","segmented-fan"],"proportional-ring":["chart","proportional-ring"],
 "region-map":["map","region-map"],"data-table":["table","evidence-table"],"connected-nodes":["diagram","node-diagram"],
 "ordered-stages":["timeline","ordered-stages"],"text-hierarchy":["text","text-hierarchy"],multiple:["mixed","mixed-components"],unknown:["unknown","review"]
});
// Strict structured response; no capability to set an approval or a destination.
export const VISUAL_OBSERVATION_SCHEMA={type:"object",additionalProperties:false,required:["layout","palette","elements","material"],properties:{
 material:{type:"object",additionalProperties:false,required:["kind","region"],properties:{kind:{type:"string",enum:["flat","periodic","gradient","photographic","mixed","unknown"]},region:{type:"string",enum:["background","data","subject","mixed","unknown"]}}},
 layout:{type:"string",enum:VISUAL_LAYOUTS},
 palette:{type:"array",maxItems:5,items:{type:"string",maxLength:7}},
 elements:{type:"array",maxItems:6,items:{type:"object",additionalProperties:false,required:["role","shape","x","y","width","height"],properties:{
  role:{type:"string",enum:roles},shape:{type:"string",enum:form},x:{type:"integer"},y:{type:"integer"},width:{type:"integer"},height:{type:"integer"}
 }}}
}};
export const VISUAL_OBSERVATION_GUIDANCE=" For every slide list visual_observation in the same response, observing composition in the image rather than inferring it from the topic or caption. Use segmented-fan for radial proportional sectors, ordered-stages for progression, material-collage for meaningful objects forming a subject, and multiple for multiple essential encodings. Label photo only when no designed encoding is essential. Palette: at most five approximate sampled dominant #RRGGBB colors; leave unknown values empty. Elements: up to six meaningful bounding boxes in 0–1000 relative units, top-left origin, including main data shape, labels, legends or links. Use unknown or empty rather than guessing. These observations are never editorial approval."+MATERIAL_READING_GUIDANCE;
const clip=(x)=>typeof x==="string"&&/^#[a-f0-9]{6}$/iu.test(x)?x.toLowerCase():null;
const box=b=>b&&ROB.has(b.role)&&FM.has(b.shape)&&[b.x,b.y,b.width,b.height].every(Number.isInteger)&&b.x>=0&&b.y>=0&&b.width>0&&b.height>0&&b.x+b.width<=1000&&b.y+b.height<=1000;
const keyOf=m=>m?.type==="video"?m.thumbnail_path:m?.storage_path;
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/u.test(x);
function dimensions(x){
 return x&&Number.isInteger(x.width)&&Number.isInteger(x.height)&&x.width>=20&&x.height>=20&&x.width*x.height<=12e6
 ?{width:x.width,height:x.height,ratio:+(x.width/x.height).toFixed(4),orientation:x.width===x.height?"square":x.width>x.height?"landscape":"portrait"}:null;
}
export function collectVisualInventory({job,slides,measurements=[],reviewed=[]}){
 const media=job?.input_snapshot?.media;
 if(!Array.isArray(media)||media.length<1||media.length>10||!Array.isArray(slides)||slides.length!==media.length||!Number.isSafeInteger(job.source_revision)||job.source_revision<1)throw Error("visual_inventory_input_invalid");
 const keys=media.map(keyOf);
 if(keys.some(k=>typeof k!=="string"||!k.length)||new Set(keys).size!==keys.length)throw Error("visual_inventory_source_invalid");
 return {version:INTAKE_VERSION,sourceRevision:job.source_revision,slides:slides.map((slide,i)=>{
  if(slide?.index!==i+1)throw Error("visual_inventory_order_invalid");
  const sourceKey=keys[i],m=measurements[i]?.mediaKey===sourceKey?measurements[i]:null, dim=dimensions(m);
  const digest=sha(m?.sha256)?m.sha256:null, raw=slide.visual_observation??{};
  let layout=L.has(raw.layout)?raw.layout:"unknown";
  const material=["flat","periodic","gradient","photographic","mixed","unknown"].includes(raw.material?.kind)&&["background","data","subject","mixed","unknown"].includes(raw.material?.region)?{kind:raw.material.kind,region:raw.material.region}:null;
  const palette=Array.isArray(raw.palette)?[...new Set(raw.palette.slice(0,5).map(clip).filter(Boolean))]:[];
  const elements=Array.isArray(raw.elements)?raw.elements.slice(0,6).filter(box).map(e=>({role:e.role,shape:e.shape,x:e.x,y:e.y,width:e.width,height:e.height})):[];
  const kind=modes.includes(slide.visual_kind)?slide.visual_kind:"unknown";
  if(layout==="freeform"&&!["unknown","photo"].includes(kind))layout="unknown";
  if(layout==="text-hierarchy"&&!["unknown","text"].includes(kind))layout="unknown";
  if(layout==="freeform"&&elements.some(e=>["legend","axis","data-grid","link"].includes(e.role)))layout="unknown";
  const [family,renderer]=byLayout[layout];
  // A separate reviewer may approve exact bytes and observed layout, never model JSON alone.
  const proof=reviewed.find(r=>r?.position===i+1&&r.mediaKey===sourceKey&&r.sourceRevision===job.source_revision&&digest&&r.mediaSha256===digest&&r.layout===layout&&r.approved===true);
  const verified=!!(proof&&dim&&slide.unreadable===false&&layout!=="unknown"&&elements.length&&palette.length);
  return {position:i+1,sourceKey,digest,dimensions:dim,kind,layout,family,renderer,palette,elements,material,
    evidence:verified?"reviewed":raw.layout?"observation":"legacy",readable:slide.unreadable===false};
 })};
}
// Plan two genuinely different compositions; grouping never removes an input reference.
export function planVisualProfiles(inventory,{rendererIds=[],groups}={}){
 const slides=inventory?.slides;
 if(inventory?.version!==INTAKE_VERSION||!Array.isArray(slides)||slides.length<1||slides.length>10)throw Error("visual_plan_input_invalid");
 const chunks=groups??slides.map(x=>[x.position]);
 if(!Array.isArray(chunks)||chunks.some(g=>!Array.isArray(g)||!g.length))throw Error("visual_plan_coverage_invalid");
 const flat=chunks.flat();
 if(flat.length!==slides.length||flat.some((x,i)=>x!==i+1))throw Error("visual_plan_coverage_invalid");
 const issue=slides.flatMap(x=>x.evidence!=="reviewed"?[{position:x.position,code:"visual_review_required"}]:!rendererIds.includes(x.renderer)?[{position:x.position,code:"renderer_missing",renderer:x.renderer}]:[]);
 const panels=chunks.map((positions,i)=>{
  const candidates=positions.map(p=>slides[p-1]),families=[...new Set(candidates.map(x=>x.family))];
  return {index:i+1,positions,families,renderers:[...new Set(candidates.map(x=>x.renderer))],palette:[...new Set(candidates.flatMap(x=>x.palette))].slice(0,5),geometry:candidates.map(x=>x.dimensions)};
 });
 const portfolio=panels.length;
 const profile=(width,height,margin,gap,columns,top,bottom)=>{
  const used=height-top-bottom, rows=Math.ceil(portfolio/columns), cardWidth=Math.floor((width-2*margin-gap*(columns-1))/columns);
  const cardHeight=Math.floor((used-gap*(rows-1))/rows);
  return {width,height,panels:panels.map((p,i)=>({...p,x:width-margin-cardWidth-(i%columns)*(cardWidth+gap),y:top+Math.floor(i/columns)*(cardHeight+gap),width:cardWidth,height:cardHeight}))};
 };
 return {state:issue.length?"review":"planned",issues:issue,sourceRevision:inventory.sourceRevision,
  telegram:profile(1080,1350,60,22,portfolio===1?1:2,218,122),
  story:profile(1080,1920,56,28,portfolio<=4?1:2,340,235)};
}
