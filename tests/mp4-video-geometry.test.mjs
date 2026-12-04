import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mp4VideoGeometry,telegramVideoGeometry,assertTelegramVideoGeometry} from '../supabase/functions/_shared/mp4-video-geometry.mjs';
import {processVideoPersian} from '../supabase/functions/_shared/video-persian-worker.mjs';
const box=(name,...data)=>{const body=Buffer.concat(data),h=Buffer.alloc(8);h.writeUInt32BE(8+body.length);h.write(name,4);return Buffer.concat([h,body]);};
function fixture(width,height,{v1=false,rotate=false,sar=null}={}){
 const offset=v1?88:76,tk=Buffer.alloc(offset+8);tk[0]=v1?1:0;const m=offset-36;tk.writeInt32BE(rotate?0:65536,m);tk.writeInt32BE(rotate?65536:0,m+4);tk.writeInt32BE(rotate?-65536:0,m+12);tk.writeInt32BE(rotate?0:65536,m+16);tk.writeInt32BE(1<<30,m+32);tk.writeUInt32BE(width*65536,offset);tk.writeUInt32BE(height*65536,offset+4);
 const handler=Buffer.alloc(12);handler.write('vide',8);const audio=Buffer.alloc(12);audio.write('soun',8);const visual=Buffer.alloc(78);visual.writeUInt16BE(width,24);visual.writeUInt16BE(height,26);let pasp=Buffer.alloc(0);if(sar){const data=Buffer.alloc(8);data.writeUInt32BE(sar[0]);data.writeUInt32BE(sar[1],4);pasp=box('pasp',data);}const table=box('stsd',Buffer.from([0,0,0,0,0,0,0,1]),box('avc1',visual,pasp));
 return box('moov',box('trak',box('tkhd',tk),box('mdia',box('hdlr',handler),box('minf',box('stbl',table)))),box('trak',box('mdia',box('hdlr',audio))));
}
test('MP4 dimensions use real video track; portrait, landscape, square, v1, rotation and SAR are distinguished',()=>{
 for(const [w,h]of [[720,1280],[1920,1080],[1080,1080]])for(const v1 of [false,true])assert.deepEqual(telegramVideoGeometry(fixture(w,h,{v1})),{width:w,height:h});
 assert.deepEqual(telegramVideoGeometry(fixture(1920,1080,{rotate:true})),{width:1080,height:1920});assert.deepEqual(mp4VideoGeometry(fixture(720,576,{sar:[16,15]})).sar,[16,15]);
 assert.throws(()=>mp4VideoGeometry(box('free',Buffer.from('tkhd vide 720x1280'))),/missing/);const bad=fixture(720,1280);bad.writeUInt32BE(99999999);assert.throws(()=>mp4VideoGeometry(bad),/invalid/);
});
test('Telegram receipt allows proportional resizes but rejects square fallback, missing and malformed geometry',()=>{
 const expected={width:720,height:1280};assert.doesNotThrow(()=>assertTelegramVideoGeometry({width:360,height:640},expected));for(const actual of [{width:320,height:320},{},{width:0,height:1280},{width:720,height:720}])assert.throws(()=>assertTelegramVideoGeometry(actual,expected),/mismatch/);
});
async function delivery(receipt={width:720,height:1280}){
 const writes=[],sent=[],bytes=fixture(720,1280),id='11111111-1111-4111-8111-111111111111';
 const db={storage:{from:()=>({createSignedUrl:async()=>({data:{signedUrl:'https://test.invalid/private.mp4'}}),download:async()=>({data:new Blob([bytes])})})},from:()=>({update(v){writes.push(v);return this},eq(){return this},select(){return this},maybeSingle:async()=>({data:{id}}),then(resolve){resolve({})}})};
 await processVideoPersian({db,job:{id,state:'delivering',actor_id:123,output_path:'subtitles/'+id+'/persian-layout-v2.mp4',translation:{headline_fa:'تیتر',caption_fa:'کپشن'}},telegram:async(method,body)=>{sent.push({method,body});return {response:{ok:true},result:{ok:true,result:{video:{file_id:'telegram_id',...receipt}}}}}});return {writes,sent};
}
test('subtitle delivery explicitly supplies MP4 geometry; wrong Telegram ratio cannot become an approved cached file',async()=>{
 const ok=await delivery();assert.equal(ok.sent[0].method,'sendVideo');assert.equal(ok.sent[0].body.width,720);assert.equal(ok.sent[0].body.height,1280);assert.equal(ok.writes.at(-1).state,'review');
 const bad=await delivery({width:320,height:320});assert.equal(bad.sent.length,1);assert.equal(bad.writes.at(-1).state,'unknown');assert.equal(bad.writes.at(-1).error_code,'video_telegram_geometry_mismatch');assert.equal(bad.writes.at(-1).output_file_id,undefined);
});
