import {assertWatermarkAudioPreserved} from '../supabase/functions/_shared/media-watermark.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mp4TrackKinds,prepareInstagramVideo} from '../supabase/functions/_shared/instagram-audio.mjs';
import {normalizeInstagramPost,instagramUrl} from '../supabase/functions/_shared/instagram-media.mjs';
const box=(type,...parts)=>{const body=Buffer.concat(parts),out=Buffer.alloc(body.length+8);out.writeUInt32BE(out.length);out.write(type,4);body.copy(out,8);return out;};
const track=kind=>box('trak',box('mdia',box('hdlr',Buffer.alloc(8),Buffer.from(kind),Buffer.alloc(4))));
const video=box('moov',track('vide')),audio=box('moov',track('soun')),both=box('moov',track('vide'),track('soun'));
const job={id:'10000000-0000-4000-8000-000000000001',actor_id:123};
const media={url:'https://s.cdninstagram.com/video.mp4',audio_url:'https://s.cdninstagram.com/audio.mp4'};
const env=k=>({CLOUDINARY_CLOUD_NAME:'test',CLOUDINARY_API_KEY:'123',CLOUDINARY_API_SECRET:'test-secret'}[k]);
function fixture(output=both){
 const calls=[],writes=[];const db={storage:{from:()=>({download:async()=>({data:null}),upload:async(path,bytes)=>{writes.push({path,bytes});return {};}})}};
 const fetcher=async(url,o)=>{calls.push({url,o});if(url.endsWith('/usage'))return Response.json({credits:{usage:1,limit:25}});if(url.endsWith('/upload'))return Response.json({public_id:o.body.get('public_id'),version:1,format:'mp4',duration:47});return new Response(output);};
 return {db,calls,writes,options:{env,fetcher,download:async()=>new Response(audio)}};
}
test('provider preserves separate audio for reels and each carousel video; unsafe audio URL is rejected',()=>{
 const post={shortCode:'ABC123',ownerUsername:'example',type:'Video',videoUrl:media.url,audioUrl:media.audio_url};
 assert.equal(normalizeInstagramPost([post],instagramUrl('https://instagram.com/reel/ABC123/')).media[0].audio_url,media.audio_url);
 assert.throws(()=>normalizeInstagramPost([{...post,audioUrl:'https://127.0.0.1/a'}],instagramUrl('https://instagram.com/reel/ABC123/')));
});
test('container inspection distinguishes real audio tracks from marker strings and rejects broken box lengths',()=>{
 assert.deepEqual(mp4TrackKinds(video),{video:true,audio:false});assert.deepEqual(mp4TrackKinds(both),{video:true,audio:true});
 assert.equal(mp4TrackKinds(box('mdat',Buffer.from('soun'))).audio,false);assert.throws(()=>mp4TrackKinds(Buffer.from([0,0,255,255,109,111,111,118])));
});
test('already muxed and genuinely silent videos make no processor request',async()=>{
 const fail=()=>{throw Error('must not call provider');};
 assert.equal((await prepareInstagramVideo({},job,media,0,both,{fetcher:fail})).audio_status,'embedded');
 assert.equal((await prepareInstagramVideo({},job,{url:media.url},0,video,{fetcher:fail})).audio_status,'source_silent');
});
test('separate audio is merged without a logo and verified before private storage',async()=>{
 const f=fixture();const result=await prepareInstagramVideo(f.db,job,media,0,video,f.options);
 assert.equal(result.audio_status,'merged');assert.equal(mp4TrackKinds(result.bytes).audio,true);assert.equal(f.writes.length,1);
 const transform=f.calls.filter(c=>c.url.endsWith('/upload')).at(-1).o.body.get('transformation');assert.match(transform,/l_audio:authenticated:newsroom:ig-audio:/);assert.doesNotMatch(transform,/watermark|radin-watermark/);
 assert.ok(f.calls.every(c=>!c.url.includes('test-secret')));
});
test('silent output from processor fails closed without saving or delivering it',async()=>{
 const f=fixture(video);await assert.rejects(prepareInstagramVideo(f.db,job,media,0,video,f.options),/instagram_audio_merge_unverified/);assert.equal(f.writes.length,0);
});
test('verified private result is reused without provider or audio download',async()=>{
 const fail=()=>{throw Error('must not call provider');};const db={storage:{from:()=>({download:async()=>({data:new Blob([both])})})}};
 assert.equal((await prepareInstagramVideo(db,job,media,0,video,{fetcher:fail,download:fail})).audio_status,'merged');
});
test('quota stop prevents media upload and silent fallback',async()=>{
 const f=fixture();f.options.fetcher=async()=>Response.json({credits:{usage:20,limit:25}});
 await assert.rejects(prepareInstagramVideo(f.db,job,media,0,video,f.options),/instagram_audio_quota_limit/);assert.equal(f.writes.length,0);
});

test('watermark stage rejects lost audio while allowing original silent media',()=>{assert.throws(()=>assertWatermarkAudioPreserved(both,video),/watermark_audio_lost/);assert.doesNotThrow(()=>assertWatermarkAudioPreserved(both,both));assert.doesNotThrow(()=>assertWatermarkAudioPreserved(video,video));});
