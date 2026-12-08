import assert from 'node:assert/strict';
import test from 'node:test';
import {tryRenderSubtitlePilot} from '../supabase/functions/_shared/video-render-pilot.mjs';

const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const style={position:'bottom',font:'bold',size:32,opacity:100,color:'#FFFFFF',background:'#000000'};
const token='test-only-not-a-real-credential-123456';
const defaults={job:{id,state:'rendering'},bytes:new Uint8Array(32),
 srt:'1\n00:00:00,000 --> 00:00:01,000\nنریشن فارسی\n',style,duration:1,
 env:k=>({RADIN_RENDER_TOKEN:token,RADIN_RENDER_SUBTITLE_PILOT_JOB:id})[k]};
test('does not send disabled, edited, in-flight, styled or oversize jobs to Render',async()=>{
 const fetcher=()=>assert.fail('unexpected network request');
 for(const change of [
   {env:()=>undefined}, {job:{...defaults.job,id:'another'}},
   {job:{...defaults.job,render_progress:{next:1}}},
   {job:{...defaults.job,style_revision:1}}, {job:{...defaults.job,subtitle_edits:{}}},
   {style:{...style,theme:'gold'}}, {duration:60.5}
 ]) assert.equal(await tryRenderSubtitlePilot({...defaults,...change,fetcher}),null);
});
test('pins destination with no redirects; 503 uses the existing route',async()=>{
 let sent=false;
 const fetcher=async(url,request)=>{
  assert.equal(url,'https://newsroom-c9x7.onrender.com/v1/subtitles');
  assert.equal(request.redirect,'error');
  assert.equal(request.headers.authorization,'Bearer '+token);
  const bytes=new Uint8Array(await request.body.arrayBuffer());
  assert.equal(new DataView(bytes.buffer).getUint32(0),new TextEncoder().encode(defaults.srt).length);
  sent=true;
  return new Response('busy',{status:503});
 };
 assert.equal(await tryRenderSubtitlePilot({...defaults,fetcher}),null);
 assert.ok(sent);
});
test('bad MP4 and mismatched length are never accepted',async()=>{
 const response=n=>new Response(new Uint8Array(32),{headers:{'content-type':'video/mp4','content-length':String(n)}});
 for(const n of [16,32,64,70*1024*1024])
  assert.equal(await tryRenderSubtitlePilot({...defaults,fetcher:async()=>response(n)}),null);
});
