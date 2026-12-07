import test from 'node:test';
import assert from 'node:assert/strict';
import {decorateStorySvg,rasterStoryWithDecoration,storyTopic} from '../supabase/functions/radin-instagram-export/story-decoration.mjs';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><text>keep</text></svg>';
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
