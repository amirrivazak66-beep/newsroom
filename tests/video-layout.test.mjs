import {test} from 'node:test';import assert from 'node:assert/strict';
import {VIDEO_LAYOUT,SUBTITLE_WATERMARK_VERSION,subtitleLogoTransform,subtitleLayerPlacement,videoWatermarkVersion,subtitleOutputPath} from '../supabase/functions/_shared/video-layout.mjs';
import {watermarkTransform} from '../supabase/functions/_shared/media-watermark.mjs';
import {subtitleSvg} from '../supabase/functions/_shared/video-persian-render.mjs';
import {cleanSubtitleVideo} from '../supabase/functions/_shared/subtitle-layout-source.mjs';
const id='10000000-0000-4000-8000-000000000001';
test('shared layout separates upper-right logo and lower subtitles; ordinary videos also avoid lower-third headlines; photos keep their placement',()=>{
 assert.match(watermarkTransform('video',true),/g_north_east,x_0.05,y_0.05/);assert.match(watermarkTransform('video',true),/w_0\.20/);assert.match(watermarkTransform('video'),/g_north_east/);assert.match(watermarkTransform('image',true),/g_south_east/);assert.match(subtitleLayerPlacement(1,2),/g_south,y_0.20/);assert.equal(VIDEO_LAYOUT.subtitles.maxLines,2);assert.equal(videoWatermarkVersion({type:'video',subtitle_job_id:id}),SUBTITLE_WATERMARK_VERSION);assert.equal(videoWatermarkVersion({type:'photo',subtitle_job_id:id}),'radin-v1');assert.equal(subtitleLogoTransform(),watermarkTransform('video',true));
});
test('two-line balanced subtitle retains every word',()=>{
 const words='سپس استئوکلاست‌ها آن را تجزیه می‌کنند و استئوبلاست‌ها متراکم‌تر و محکم‌تر بازسازی‌اش می‌کنند';const svg=subtitleSvg(words);assert.equal((svg.match(/<text /g)||[]).length,2);for(const word of words.split(' '))assert.ok(svg.includes(word));assert.equal(subtitleOutputPath(id),'subtitles/'+id+'/persian-layout-v2.mp4');
});
test('layout repair reads clean private source rather than stacking on prior logo',async()=>{
 const downloads=[],filters=[];const db={from:()=>({select(){return this},eq(k,v){filters.push([k,v]);return this},maybeSingle:async()=>({data:{id,item_id:'item',actor_id:123,state:'applied',output_path:'subtitles/'+id+'/persian.mp4'}})}),storage:{from:()=>({download:async path=>{downloads.push(path);return {data:new Blob([new Uint8Array(20)])}}})}};
 const result=await cleanSubtitleVideo(db,{id:'item',telegram_chat_id:123,instagram_media:[{type:'video',file_id:'old_watermarked',subtitle_job_id:id}]},'old_watermarked');assert.ok(result.identity.endsWith('persian-layout-v2.mp4'));assert.equal(downloads[0],subtitleOutputPath(id));assert.ok(filters.some(([k,v])=>k==='actor_id'&&v===123));assert.equal(await cleanSubtitleVideo(db,{instagram_media:[]},'other'),null);
});
import {renderOnlyVideoLayout} from '../supabase/functions/_shared/video-layout-repair.mjs';
test('render-only repair can preview locked publication without editing news, translating or sending',async()=>{
 const calls=[],writes=[];const box=(type,body)=>{const b=Buffer.alloc(body.length+8);b.writeUInt32BE(b.length);b.write(type,4);body.copy(b,8);return b;};const handler=Buffer.concat([Buffer.alloc(8),Buffer.from('soun'),Buffer.alloc(4)]);const audio=box('moov',box('trak',box('mdia',box('hdlr',handler))));
 const job={id,item_id:'item',actor_id:123,state:'applied',media_index:0,source_path:'ig/123/source.mp4',transcript:{segments:[{start:0,end:2,text:'text'}]},translation:{lines_fa:['متن فارسی']}};
 const db={from:table=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:table==='video_persian_jobs'?job:{telegram_chat_id:123,instagram_media:[{subtitle_job_id:id}],publication_state:'unknown'}})}),storage:{from:()=>({download:async path=>{calls.push(path);return path.endsWith('source.mp4')?{data:new Blob([audio])}:{data:null}},upload:async(path)=>{writes.push(path);return {}},createSignedUrl:async()=>({data:{signedUrl:'https://private.example/download'}})})}};
 const result=await renderOnlyVideoLayout(db,id,['123'],{render:async()=>audio});assert.equal(result.preview_only,true);assert.equal(writes.length,1);assert.equal(writes[0],subtitleOutputPath(id));await assert.rejects(renderOnlyVideoLayout(db,id,['999'],{render:async()=>{throw Error('must not render')}}),/layout_job_unavailable/);
});
