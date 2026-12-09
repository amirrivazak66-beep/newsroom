import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanSubtitleVideo} from '../supabase/functions/_shared/subtitle-layout-source.mjs';

const id='10000000-0000-4000-8000-000000000001';
const itemId='10000000-0000-4000-8000-000000000002';
const source='applied_telegram_subtitle_video';
const goldline='subtitles/'+id+'/goldline-v1.mp4';
const item={id:itemId,telegram_chat_id:123,instagram_media:[{type:'video',file_id:source,subtitle_job_id:id}]};

function database(output_path,style_revision=0,available=true){
 const downloaded=[];
 const filters={};
 const query={
  select(){return this;},
  eq(key,value){filters[key]=value;return this;},
  async maybeSingle(){return {data:{id,output_path,style_revision,state:'applied'}};},
 };
 const db={
  from(table){assert.equal(table,'video_persian_jobs');return query;},
  storage:{from(bucket){
   assert.equal(bucket,'instagram-imports');
   return {async download(path){downloaded.push(path);return {data:available?new Blob(['video']):null};}};
  }},
 };
 return {db,downloaded,filters};
}

test('watermark uses the saved Goldline output for the applied Instagram subtitle',async()=>{
 const {db,downloaded,filters}=database(goldline);
 const result=await cleanSubtitleVideo(db,item,source);
 assert.deepEqual(filters,{id,item_id:itemId,actor_id:123});
 assert.deepEqual(downloaded,[goldline]);
 assert.equal(result.identity,'subtitle:'+id+':'+goldline);
 assert.equal(await result.response.text(),'video');
});

test('Goldline cannot use another job path, an older style or a fallback file',async()=>{
 for(const [path,revision] of [[goldline.replace(id,itemId),0],[goldline,1]]){
  const {db,downloaded}=database(path,revision);
  await assert.rejects(cleanSubtitleVideo(db,item,source),/watermark_subtitle_source_invalid/);
  assert.deepEqual(downloaded,[]);
 }
 const {db,downloaded}=database(goldline,0,false);
 await assert.rejects(cleanSubtitleVideo(db,item,source),/watermark_subtitle_source_unavailable/);
 assert.deepEqual(downloaded,[goldline]);
});
