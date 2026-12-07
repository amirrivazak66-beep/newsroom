import test from 'node:test';
import assert from 'node:assert/strict';
import {collectVisualInventory,planVisualProfiles} from '../supabase/functions/radin-instagram-production/visual-intake.mjs';
import {compileReviewedAlbum} from '../supabase/functions/radin-instagram-production/visual-album-compositor.mjs';

const layouts=['segmented-fan','data-table','region-map','material-collage','ordered-stages','connected-nodes','axes-bars','text-hierarchy','portrait-cutout','numbered-grid'];
const shapeFor=['path','rect','path','circle','line','line','rect','text','path','line'];
function make(count=1,{review=true}={}){
 const media=Array.from({length:count},(_,i)=>({storage_path:'copy/'+i,type:'photo'})), job={source_revision:3,input_snapshot:{media}};
 const observations=media.map((_,i)=>({index:i+1,unreadable:false,visual_kind:'mixed',visual_observation:{layout:layouts[i],palette:['#213456','#DC3340'],elements:[{role:'shape',shape:'path',x:0,y:0,width:800,height:900},{role:'label',shape:'text',x:0,y:900,width:800,height:60}]}}));
 if(count>7)observations[7].visual_kind='text';
 const measurements=media.map((m,i)=>({mediaKey:m.storage_path,width:1080,height:i===0?1350:1920,sha256:String(i+1).repeat(64).slice(0,64)}));
 const reviewed=review?measurements.map((m,i)=>({mediaKey:m.mediaKey,mediaSha256:m.sha256,sourceRevision:3,position:i+1,layout:layouts[i],approved:true})):[];
 const inventory=collectVisualInventory({job,slides:observations,measurements,reviewed});
 return {job,observations,measurements,reviewed,inventory};
}
const ids=i=>i.slides.map(s=>s.renderer);
function records(source,groups){
 return groups.map(positions=>({positions,aspect:1,sourceRevision:source.sourceRevision,reviewed:true,
   sources:positions.map(pos=>{const x=source.slides[pos-1];return {position:pos,mediaKey:x.sourceKey,sha256:x.digest,family:x.family};}),
   elements:positions.flatMap((position,k)=>{
    const x=position-1, h=k*100;
    const elem=shapeFor[x]==='text'?[]:[{fill:'#dc3340',stroke:'#213456',type:shapeFor[x],x:100+h,y:100+h,w:200,h:200,r:40,x2:300,y2:300,d:'M100 100 L600 180 L410 440 Z',sourcePosition:position}];
    return [...elem,{type:'text',fill:'#213456',x:500,y:680+k*150,size:130,text:'نمونه '+position,sourcePosition:position}];
   })
 }));
}
const logoData='data:image/png;base64,AAAA';
test('observational AI response never self-approves, dimensions come from bytes receipt',()=>{
 const u=make(1,{review:false});
 u.observations[0].visual_observation.approved=true;u.observations[0].visual_observation.width=1;
 const inventory=collectVisualInventory({job:u.job,slides:u.observations,measurements:u.measurements});
 assert.equal(inventory.slides[0].evidence,'observation');
 assert.equal(inventory.slides[0].dimensions.width,1080);
 assert.equal(compileReviewedAlbum(inventory,[],{rendererIds:ids(inventory)}).state,'review');
});
test('stale media or revision invalidates review',()=>{
 const u=make(2);u.reviewed[0].sourceRevision=2;u.reviewed[1].mediaSha256='f'.repeat(64);
 const inventory=collectVisualInventory({job:u.job,slides:u.observations,measurements:u.measurements,reviewed:u.reviewed});
 assert.ok(inventory.slides.every(x=>x.evidence==='observation'));
});
test('photo with data legend cannot be treated as plain freeform',()=>{
 const u=make(1);const o=u.observations[0];o.visual_kind='photo';o.visual_observation.layout='freeform';o.visual_observation.elements[0].role='legend';
 const x=collectVisualInventory({job:u.job,slides:u.observations,measurements:u.measurements});
 assert.equal(x.slides[0].layout,'unknown');
});
for(const size of [1,6,10])test('one SVG per platform covers all '+size+' source slides',()=>{
 const {inventory}=make(size);
 const groups=Array.from({length:size},(_,i)=>[i+1]);
 const x=compileReviewedAlbum(inventory,records(inventory,groups),{rendererIds:ids(inventory),groups,headline:'داستان یک تغییر',logoData});
 assert.equal(x.state,'ready_for_visual_qa');
 assert.equal(x.telegram.height,1350);assert.equal(x.story.height,1920);
 assert.equal([...x.telegram.svg.matchAll(/data-slides=/g)].length,size);
 assert.equal([...x.story.svg.matchAll(/data-slides=/g)].length,size);
 assert.notEqual(x.telegram.svg,x.story.svg);
});
test('a joint panel can retain two inputs only with artifact proof for both',()=>{
 const {inventory}=make(2),groups=[[1,2]],p=records(inventory,groups);
 const options={rendererIds:ids(inventory),groups,headline:'طرح مشترک',logoData};
 assert.match(compileReviewedAlbum(inventory,p,options).telegram.svg,/data-slides="1,2"/);
 p[0].elements=p[0].elements.filter(x=>x.sourcePosition!==2);
 assert.throws(()=>compileReviewedAlbum(inventory,p,options),/visual_group_coverage_invalid/);
 assert.throws(()=>planVisualProfiles(inventory,{rendererIds:ids(inventory),groups:[[1]]}),/visual_plan_coverage_invalid/);
});
test('styling mismatches, missing labels and tiny text do not pass',()=>{
 const {inventory}=make(10),groups=inventory.slides.map(x=>[x.position]);
 const opts={rendererIds:ids(inventory),groups,headline:'گزارش',logoData};
 let p=records(inventory,groups);p[0].elements[0].fill='#000000';
 assert.throws(()=>compileReviewedAlbum(inventory,p,opts),/visual_group_palette_not_reviewed/);
 p=records(inventory,groups);p[0].elements.pop();
 assert.throws(()=>compileReviewedAlbum(inventory,p,opts),/visual_group_label_required/);
 p=records(inventory,groups);p[0].elements[1].size=45;
 assert.throws(()=>compileReviewedAlbum(inventory,p,opts),/visual_album_text_would_be_unreadable/);
});
test('unknown or missing renderers never substitute a generic card',()=>{
 const {inventory}=make(1),p=planVisualProfiles(inventory,{rendererIds:[]});
 assert.deepEqual(p.issues,[{position:1,code:'renderer_missing',renderer:'segmented-fan'}]);
});
