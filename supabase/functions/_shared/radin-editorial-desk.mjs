export const EDITORIAL_POLICY_VERSION='radin-desk-v1';
export const DESKS=Object.freeze(['intake','read','research','write','lab','editor']);
const BEATS=new Set(['economy','politics','society','sports','health','culture','technology','general']);
const FORMAT=new Set(['reported_news','analysis','guide','reflective']);
const verdicts=new Set(['confirmed','attributed','disputed','unverified']);
const no=/[\u0000-\u0008\u000b-\u001f]/u;
const validText=(v,max=700)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!no.test(v);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const ids=x=>Array.isArray(x)&&x.every(v=>validText(v,96))&&new Set(x).size===x.length;
const digest=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const requiredCredit=c=>['attributed','disputed'].includes(c.verdict)||c.requiresCredit===true;

export function createDeskFile({itemId,revision,origin,sourceIdentity}){
 assert(validText(itemId,96)&&Number.isSafeInteger(revision)&&revision>=1&&['telegram_forward','instagram_import','submitted_link'].includes(origin)&&validText(sourceIdentity,320),'desk_bad_intake');
 return {policy:EDITORIAL_POLICY_VERSION,itemId,revision,stage:'intake',intake:{origin,sourceIdentity},receipts:[]};
}
function checkedSources(c,refs){
 return c.sourceIds.map(id=>refs.find(r=>r.id===id)).filter(Boolean);
}
export function checkResearch(read,evidence){
 assert(object(evidence)&&Array.isArray(evidence.sources)&&evidence.sources.length<=40&&Array.isArray(evidence.claims),'desk_bad_research');
 assert(evidence.sources.every(r=>object(r)&&validText(r.id,96)&&validText(r.originId,160)&&validText(r.title,250)&&['primary','independent','forward'].includes(r.type)&&r.reviewed===true&&validText(r.evidenceExcerpt,650)
   &&(r.type==='forward'||typeof r.url==='string'&&/^https:\/\//.test(r.url))),'desk_source_not_reviewed');
 assert(ids(evidence.sources.map(r=>r.id))&&ids(evidence.claims.map(c=>c.id)), 'desk_duplicate_evidence');
 assert(evidence.checked===true,'desk_research_not_completed');
 assert(evidence.claims.length===read.claims.length&&read.claims.every(c=>evidence.claims.some(r=>r.id===c.id)),'desk_claim_missing');
 for(const c of evidence.claims){
  assert(object(c)&&verdicts.has(c.verdict)&&ids(c.sourceIds),'desk_bad_claim');
  const matched=checkedSources(c,evidence.sources);
  assert(matched.length===c.sourceIds.length,'desk_unknown_source');
  if(c.verdict==='confirmed')assert(matched.some(s=>s.type==='primary')||new Set(matched.filter(s=>s.type==='independent').map(s=>s.originId)).size>=2,'desk_circular_confirmation');
  if(requiredCredit(c))assert(validText(c.credit,240)&&matched.length>=1,'desk_attribution_required');
 }
 return evidence;
}
function checkedWrite(read,research,write){
 assert(object(write)&&validText(write.title,160)&&validText(write.body,2200)&&validText(write.caption,780)&&ids(write.claimIds)&&object(write.credits)&&digest(write.contentHash),'desk_bad_copy');
 assert(write.claimIds.every(id=>research.claims.some(c=>c.id===id)),'desk_added_unreviewed_claim');
 const essential=read.claims.filter(c=>c.essential===true);
 assert(essential.every(c=>write.claimIds.includes(c.id)),'desk_material_claim_omitted');
 const used=research.claims.filter(c=>write.claimIds.includes(c.id));
 assert(used.every(c=>c.verdict!=='unverified'),'desk_unverified_claim');
 if(read.format==='reported_news')assert(used.length&&used.some(c=>c.verdict==='confirmed'||c.verdict==='attributed'),'desk_news_needs_reporting');
 for(const c of used)if(requiredCredit(c)){
  assert(write.credits[c.id]===c.credit&&[write.body,write.caption].some(x=>x.includes(c.credit)),'desk_attribution_missing');
 }
 assert(!write.originalReportingClaim||used.length>0&&used.every(c=>checkedSources(c,research.sources).some(s=>s.type!=='forward'&&s.originalReporting===true)),'desk_false_firsthand');
 return write;
}
export function advanceDesk(file,stage,data,{actor,who}){
 assert(object(file)&&file.policy===EDITORIAL_POLICY_VERSION&&DESKS[DESKS.indexOf(file.stage)+1]===stage&&validText(actor,160),'desk_wrong_order');
 assert(object(data)&&data.revision===file.revision,'desk_stale_revision');
 switch(stage){
  case 'read':
   assert(BEATS.has(data.beat)&&FORMAT.has(data.format)&&validText(data.takeaway,260)&&Array.isArray(data.claims)&&data.claims.length<=30&&ids(data.claims.map(c=>c.id))&&data.claims.every(c=>validText(c.text,600)&&validText(c.evidenceLocator,160)),'desk_bad_read');
   break;
  case 'research':
   assert(who==='verifier','desk_verifier_required'); checkResearch(file.read,data); break;
  case 'write':
   assert(who==='writer'&&data.beat===file.read.beat,'desk_specialist_required'); checkedWrite(file.read,file.research,data); break;
  case 'lab':
   assert(who==='lab'&&data.contentHash===file.write.contentHash&&digest(data.assetHash)&&data.outputCount===1&&data.format==='telegram_4_5'&&data.redrawn===true&&data.logoClear===true&&data.textInBounds===true&&data.sourceNumbersPreserved===true&&data.rightsChecked===true,'desk_lab_rejected');
   break;
  case 'editor':
   assert(who==='human_editor'&&data.explicit===true&&data.contentHash===file.write.contentHash&&data.assetHash===file.lab.assetHash&&digest(data.payloadHash),'desk_editor_signoff_required');
   break;
  default:throw Error('desk_unknown_stage');
 }
 return {...file,stage,[stage]:data,receipts:[...file.receipts,{stage,actor,who,revision:file.revision}]};
}
export function deskCanQueue(file,{revision,payloadHash}){
 return file?.policy===EDITORIAL_POLICY_VERSION&&file.stage==='editor'&&file.revision===revision&&digest(payloadHash)&&file.editor?.payloadHash===payloadHash&&file.editor?.explicit===true&&file.receipts?.at(-1)?.who==='human_editor';
}
export const EDITORIAL_WRITING_GUIDE='Write as a specialist desk in the selected beat, not the source account. Rewrite from checked facts and add only verified context. Separate news, analysis, guides and reflections. Keep precise numbers, their units, dates and qualifiers. Remove source promotional marks or generic signature lines, not necessary attribution. Never present a forwarded claim as independently confirmed. Do not state that research was done if only the source was read.';

// Adapters must be explicitly provided by an authenticated server. This runner does not publish,
// send messages, pay a provider or approve its own draft. The adapter owns budget authorization.
export async function runDeskDraft(file,{read,research,write,lab,checkpoint}){
 let current=file;
 for(const [stage,who,execute] of [['read','reader',read],['research','verifier',research],['write','writer',write],['lab','lab',lab]]){
  if(DESKS.indexOf(current.stage)>=DESKS.indexOf(stage))continue;
  if(typeof execute!=='function')return {state:'held',reason:'desk_adapter_required',file:current};
  try{
   const next=await execute(current);
   if(next?.held===true)return {state:'held',reason:'desk_review_needed',file:current};
   const advanced=advanceDesk(current,stage,next?.data,{actor:next?.actor,who});
   if(typeof checkpoint!=='function'||await checkpoint(advanced,current.stage)!==true)return {state:'held',reason:'desk_checkpoint_required',file:current};
   current=advanced;
  }catch(e){return {state:'held',reason:/^desk_[a-z_]+$/.test(e?.message)?e.message:'desk_adapter_failed',file:current};}
 }
 return {state:current.stage==='editor'?'approved':'awaiting_editor',file:current};
}
