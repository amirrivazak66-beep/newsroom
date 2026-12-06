/** Lock the semantic and visual family before selecting a renderer. Candidate for editorial review. */
const families=new Set(["map","interval","chart","table","diagram","photo","text"]);
export function selectReferenceRenderer({declaredFamily,outputFamily,rendererAvailable,structuredEvidence}){
  if(!families.has(declaredFamily)||!families.has(outputFamily))throw Error("reference_visual_family_unknown");
  if(declaredFamily!==outputFamily)throw Error("reference_visual_family_changed");
  if(rendererAvailable!==true)throw Error("reference_visual_renderer_unavailable");
  if(["map","interval","chart","table","diagram"].includes(declaredFamily)&&structuredEvidence!==true)throw Error("reference_visual_evidence_incomplete");
  return "reference:"+declaredFamily;
}
const isPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const regionKey=/^[A-Z0-9]{2,6}$/u;
const colorKey=/^#[0-9a-f]{6}$/iu;
export function validateReferenceMap(geometry,readings,palette){
  if(!geometry||geometry.shapeFamily!=="map"||!Number.isFinite(geometry.width)||!Number.isFinite(geometry.height)||
     geometry.width<100||geometry.height<100||geometry.width>2000||geometry.height>2000||
     !geometry.regions||!Array.isArray(readings)||readings.length<3||readings.length>120||
     !palette||Object.values(palette).some(clr=>!colorKey.test(clr)))throw Error("reference_map_invalid");
  selectReferenceRenderer({declaredFamily:"map",outputFamily:"map",rendererAvailable:true,structuredEvidence:true});
  const regionIds=new Set(),marks=new Set();
  for(const row of readings){
    if(!row||!regionKey.test(row.region)||regionIds.has(row.region)||
      !Object.hasOwn(geometry.regions,row.region)&&!Object.hasOwn(geometry.insets??{},row.region)||
      !Number.isFinite(row.value)||!Object.hasOwn(palette,row.band)||!isPoint(row.anchor)||
      row.anchor[0]<0||row.anchor[0]>geometry.width||row.anchor[1]<0||row.anchor[1]>geometry.height||
      typeof row.evidence!=="string"||!row.evidence.trim()||marks.has(row.evidence))throw Error("reference_map_evidence_missing_or_duplicate");
    if(row.microLabel!=null&&(typeof row.microLabel!=="string"||row.microLabel.length>35||/[<>@]/u.test(row.microLabel)))throw Error("reference_map_invalid");
    regionIds.add(row.region);marks.add(row.evidence);
  }
  for(const [id,path] of [...Object.entries(geometry.regions),...Object.entries(geometry.insets??{})]){
    if(!regionKey.test(id)||typeof path!=="string"||!/^M[MLZ0-9 .-]+$/u.test(path))throw Error("reference_map_vector_invalid");
  }
  return readings;
}
