import assert from "node:assert/strict";
import {test} from "node:test";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {readStudioVideoMetadata,guardStudioFrame,studioVideoMatchesReceipt} from "./studio_video_info.mjs";
const d=mkdtempSync(join(tmpdir(),"radin-mp4-"));
const ff=(args)=>execFileSync("ffmpeg",["-nostdin","-hide_banner","-loglevel","error","-y",...args]);
test("extracts dimensions and duration from a real faststart portrait and rejects empty headers",()=>{
 try{
 const video=join(d,"portrait.mp4"), rotated=join(d,"rotated.mp4");
 ff(["-f","lavfi","-i","color=size=720x1280:rate=5","-t","1.4","-c:v","libx264","-threads","1","-movflags","+faststart",video]);
 const data=readFileSync(video);
 const md=readStudioVideoMetadata(data.subarray(0,2000));
 assert.deepEqual(md,{width:720,height:1280,duration:2,seconds:1.4});
 assert.equal(readStudioVideoMetadata(data.subarray(0,28)),null);
 assert.deepEqual(guardStudioFrame(md,md),{width:720,height:1280,duration:2});
 assert.throws(()=>guardStudioFrame(md,{...md,width:640}),/studio_frame_mismatch/);
 assert.equal(studioVideoMatchesReceipt({...md,duration:0},md),false);
 ff(["-display_rotation:v:0","90","-i",video,"-c","copy","-movflags","+faststart",rotated]);
 const view=readStudioVideoMetadata(readFileSync(rotated));
 assert.equal(view.width,1280);assert.equal(view.height,720);
 }finally{rmSync(d,{recursive:true,force:true});}
});
