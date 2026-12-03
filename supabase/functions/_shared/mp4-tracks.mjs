// Inspect ISO BMFF track handlers, not arbitrary strings inside media samples.
export function mp4TrackKinds(bytes){
 const tracks=new Set(),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const walk=(start,end,depth)=>{
  if(depth>5)throw Error('instagram_video_container_invalid');
  for(let at=start;at+8<=end;){
   let size=view.getUint32(at),header=8;
   const type=String.fromCharCode(...bytes.slice(at+4,at+8));
   if(size===1){if(at+16>end)throw Error('instagram_video_container_invalid');size=view.getUint32(at+8)*4294967296+view.getUint32(at+12);header=16;}
   if(size===0)size=end-at;
   if(!Number.isSafeInteger(size)||size<header||at+size>end)throw Error('instagram_video_container_invalid');
   if(['moov','trak','mdia'].includes(type))walk(at+header,at+size,depth+1);
   if(type==='hdlr'&&size>=header+12)tracks.add(String.fromCharCode(...bytes.slice(at+header+8,at+header+12)));
   at+=size;
  }
 };
 walk(0,bytes.length,0);return {video:tracks.has('vide'),audio:tracks.has('soun')};
}

