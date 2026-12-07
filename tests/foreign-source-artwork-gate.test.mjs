import test from 'node:test';
import assert from 'node:assert/strict';
import {requiresForeignSourceArtwork} from '../supabase/functions/radin-instagram-production/foreign-source-artwork-gate.mjs';
for(const family of ['photo','text','table','chart','diagram','map','mixed','unknown'])test('protects '+family+' for 1 to 10 slides',()=>{
 for(let count=1;count<=10;count++){
  const slides=Array.from({length:count},(_,i)=>({source_language:i===count-1?'other':'fa',visual_kind:family}));
  assert.equal(requiresForeignSourceArtwork({copy:{slides}}),true);
  slides.at(-1).source_language='mixed';
  assert.equal(requiresForeignSourceArtwork({copy:{slides}}),true);
  slides.at(-1).source_language='fa';
  assert.equal(requiresForeignSourceArtwork({copy:{slides,source_caption_language:'other'}}),false);
 }
});
test('unread language is not guessed from a foreign caption',()=>{
 assert.equal(requiresForeignSourceArtwork({copy:{slides:[{source_language:'unknown'}],source_caption_language:'other'}}),false);
});
