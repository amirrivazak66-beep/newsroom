import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeStorySource,renderNativeStory} from '../supabase/functions/radin-instagram-production/story-package-native.mjs';
import {NATIVE_POSTER_VERSION,RADIN_REPRODUCTION_SIGNATURE} from '../supabase/functions/radin-instagram-production/native-reproduction.mjs';
const actor=42,item={id:'item',telegram_chat_id:actor,editorial_revision:7,instagram_media:[{file_id:'telegram-poster'}]};
const job={id:'job',actor_id:actor,item_id:item.id,state:'ready',source_revision:7,output_count:1,copy:{caption:'text\n'+RADIN_REPRODUCTION_SIGNATURE,posters:[{}]},outputs:[{type:'photo',file_id:'telegram-poster',render_version:NATIVE_POSTER_VERSION}]};
const logo='data:image/png;base64,AAAA';
test('uses only matching ready or applied exact copy of the owner and current revision',()=>{
  assert.equal(nativeStorySource(item,[job],actor),job);
  assert.equal(nativeStorySource(item,[{...job,source_revision:6}],actor),null);
  assert.equal(nativeStorySource(item,[{...job,item_id:'different'}],actor),null);
  assert.equal(nativeStorySource(item,[job],67),null);
  assert.equal(nativeStorySource({...item,review_status:'rejected'},[job],actor),null);
  const applied={...job,state:'applied',source_revision:6};
  assert.equal(nativeStorySource(item,[applied],actor),applied);
  assert.equal(nativeStorySource({...item,instagram_media:[{file_id:'other'}]},[applied],actor),null);
});
test('native Story is independently laid out, uses only brand raster, and keeps all labels',()=>{
  const svg=renderNativeStory({headline:'عادت‌هایی برای بازبینی',kicker:'مدیریت مالی',rows:Array.from({length:9},(_,i)=>({label:'عنوان بخش '+(i+1),value:''}))},logo);
  assert.match(svg,/width="1080" height="1920"/u);
  assert.equal((svg.match(/<image\b/gu)??[]).length,1);
  assert.match(svg,/عنوان بخش ۹/u);
  assert.ok(svg.includes(RADIN_REPRODUCTION_SIGNATURE));
});
test('holds unsupported content rather than overflowing or omitting numeric values',()=>{
  const base={headline:'داده‌های مالی',kicker:'اقتصاد'};
  const svg=renderNativeStory({...base,rows:[{label:'مورد اول',value:'۱۲ درصد'},{label:'مورد دوم',value:'۷ درصد'}],unit:'رشد سالانه'},logo);
  assert.match(svg,/۱۲ درصد/u);
  assert.match(svg,/رشد سالانه/u);
  assert.throws(()=>renderNativeStory({...base,rows:Array.from({length:11},()=>({label:'عنوان',value:'۱'}))},logo),/story_reflow_required/);
});

test('approved map Story requires the verified preserved map and its exact original media',()=>{
 const map={...job,input_snapshot:{media:[{storage_path:'source-image'}]},copy:{...job.copy,reference_visual:{family:'map',sourceIndex:1,mediaKey:'source-image',reviewed:true}},outputs:[{...job.outputs[0],render_version:'radin-reference-map-v1'}]};
 assert.equal(nativeStorySource(item,[map],actor),map);
 assert.equal(nativeStorySource(item,[{...map,input_snapshot:{media:[{storage_path:'different'}]}}],actor),null);
});
