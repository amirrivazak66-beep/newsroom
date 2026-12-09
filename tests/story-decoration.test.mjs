import test from 'node:test';
import assert from 'node:assert/strict';
import {decorateStorySvg,rasterStoryWithDecoration,storyTopic} from '../supabase/functions/radin-instagram-export/story-decoration.mjs';
import {renderStoryPng} from '../supabase/functions/radin-instagram-export/story-template.mjs';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><text>keep</text></svg>';
test('story rendering retries the base template when its decoration cannot render',()=>{
 const attempts=[];
 const result=renderStoryPng({
  imageData:'data:image/png;base64,AAAA',
  title:'خبر فناوری',
  summary:'خلاصهٔ خبر برای بازبینی',
 },source=>{
  attempts.push(source);
  if(source.includes('data-radin-story-decoration='))throw Error('decoration failed');
  return Uint8Array.of(137,80,78,71);
 });
 assert.equal(attempts.length,2);
 assert.match(attempts[0],/data-radin-story-decoration=/);
 assert.doesNotMatch(attempts[1],/data-radin-story-decoration=/);
 assert.deepEqual(result,Uint8Array.of(137,80,78,71));
});
test('selects story accents across subjects and graphic types',()=>{
 for(const [text,family,k] of [['هورمون‌های شادی','','brain'],['اقتصاد','','economy'],['', 'map','map'],['','photo','photo'],['ورزش','','sports'],['','diagram','network'],['فناوری','','science']])assert.equal(storyTopic(text,family),k);
});
test('does not draw over protected boxes or repeat decoration',()=>{
 const next=decorateStorySvg(svg,{subject:'مغز',zones:[{x:50,y:38,w:980,h:123},{x:50,y:1764,w:980,h:118}],protectedZones:[{x:49,y:37,w:982,h:125}]});
 assert.equal(next.match(/data-radin-story-decoration=/g).length,1);
 assert.equal(decorateStorySvg(next,{}),next);
 assert.match(next,/<text>keep<\/text>/);
});
test('skips bad coordinates and non-story sizes',()=>{
 assert.equal(decorateStorySvg(svg,{zones:[{x:0,y:0,w:900,h:80}]}),svg);
 const post=svg.replaceAll('1920','1350');
 assert.equal(decorateStorySvg(post,{}),post);
});
test('a decoration rendering error falls back exactly once',()=>{
 const calls=[];const bytes=Uint8Array.of(7);
 assert.equal(rasterStoryWithDecoration(svg,{},s=>{calls.push(s);if(s!==svg)throw Error('art fault');return bytes}),bytes);
 assert.equal(calls.length,2);
});
test('an oversized decorated render falls back',()=>{
 let attempts=0;const bytes=Uint8Array.of(7);
 assert.equal(rasterStoryWithDecoration(svg,{},s=>{attempts++;return s===svg?bytes:new Uint8Array(5000001)}),bytes);
 assert.equal(attempts,2);
});
test('uses actual footer bounds and fails open if no space',async()=>{
 const {storyFooterBand}=await import('../supabase/functions/radin-instagram-export/story-decoration.mjs');
 assert.deepEqual(storyFooterBand(1706),{x:48,y:1718,w:984,h:162});
 assert.equal(storyFooterBand(1850),null);
 assert.match(decorateStorySvg(svg,{subject:'مغز'}),/data-layout="isometric"/);
});
test('measures occupied header and lower footer in 9:16 SVG',async()=>{
 const {storyBandsFromSvg}=await import('../supabase/functions/radin-instagram-export/story-decoration.mjs');
 assert.deepEqual(storyBandsFromSvg('<rect x="44" y="1600" width="984" height="111"/><text x="400" y="90">logo</text>'),[{x:48,y:1723,w:984,h:157}]);
 assert.ok(storyBandsFromSvg('<text x="400" y="1735">footer</text>').at(-1).y>1735);
 assert.equal(storyBandsFromSvg('<text x="400" y="1845">footer</text>').length,1);
});
test('chooses a single spaced vignette and prioritizes the footer',()=>{
 const top={x:48,y:38,w:984,h:132}, bridge={x:48,y:1350,w:984,h:196}, lower={x:48,y:1723,w:984,h:157};
 const out=decorateStorySvg(svg,{subject:'مغز',zones:[top,bridge,lower]});
 assert.equal(out.match(/data-radin-story-decoration=/g).length,1);
 assert.match(out,/translate\(540 1807\.78\)/);
 assert.equal(decorateStorySvg(svg,{zones:[{x:48,y:1723,w:984,h:70}]}),svg);
});
