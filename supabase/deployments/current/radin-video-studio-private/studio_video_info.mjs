// Read the container's display geometry and time for Telegram, independently of its thumbnail.
const TYPE=/^[\x20-\x7e]{4}$/;
function* boxes(view, start, end, truncatedTop=false) {
  let n=0;
  while(start+8<=end&&n++<8192){
    let size=view.getUint32(start), head=8;
    const type=String.fromCharCode(...new Uint8Array(view.buffer,view.byteOffset+start+4,4));
    if(!TYPE.test(type))throw Error("video_metadata_box");
    if(size===1){
      if(start+16>end) return;
      const wide=view.getBigUint64(start+8);
      if(wide>BigInt(Number.MAX_SAFE_INTEGER))throw Error("video_metadata_size");
      size=Number(wide);head=16;
    }else if(size===0)size=end-start;
    if(size<head)throw Error("video_metadata_size");
    if(size>end-start){if(truncatedTop)return;throw Error("video_metadata_size");}
    yield {type,start:start+head,end:start+size};start+=size;
  }
}
function find(view, parent, type){
  return parent&&[...boxes(view,parent.start,parent.end)].find(b=>b.type===type);
}
export function readStudioVideoMetadata(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const movie=[...boxes(v,0,v.byteLength,true)].find(b=>b.type==="moov");
  if(!movie) return null;
  const header=find(v,movie,"mvhd");
  if(!header||header.end-header.start<32)throw Error("video_metadata_duration");
  const mv=header.start, ver=v.getUint8(mv);
  if(ver!==0&&ver!==1)throw Error("video_metadata_duration");
  const scale=v.getUint32(mv+(ver===1?20:12));
  const ticks=ver===1?Number(v.getBigUint64(mv+24)):v.getUint32(mv+16);
  const seconds=ticks/scale;
  if(!Number.isFinite(seconds)||seconds<=0||seconds>181)throw Error("video_metadata_duration");
  const tracks=[];
  for(const entry of boxes(v,movie.start,movie.end)){
    if(entry.type!=="trak")continue;
    const handler=find(v,find(v,entry,"mdia"),"hdlr");
    if(!handler||handler.end-handler.start<12||v.getUint32(handler.start+8)!==0x76696465)continue;
    const h=find(v,entry,"tkhd"), begin=h?.start;
    if(!h||h.end-begin<84)throw Error("video_metadata_dimensions");
    const version=v.getUint8(begin);
    if(version!==0&&version!==1)throw Error("video_metadata_dimensions");
    const m=begin+(version===1?52:40);
    if(h.end<m+44)throw Error("video_metadata_dimensions");
    let width=v.getUint32(m+36)/65536,height=v.getUint32(m+40)/65536;
    const a=v.getInt32(m), b=v.getInt32(m+4), c=v.getInt32(m+12), d=v.getInt32(m+16);
    if(a===0&&d===0&&Math.abs(b)===65536&&Math.abs(c)===65536&&b===-c) [width,height]=[height,width];
    else if(!(b===0&&c===0&&Math.abs(a)===65536&&Math.abs(d)===65536))throw Error("video_metadata_transform");
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width>4096||height>4096)throw Error("video_metadata_dimensions");
    tracks.push({width,height,duration:Math.ceil(seconds),seconds});
  }
  if(tracks.length!==1)throw Error("video_metadata_video_track");
  return tracks[0];
}
export function guardStudioFrame(source, output){
  if(!source||!output||source.width!==output.width||source.height!==output.height)throw Error("studio_frame_mismatch");
  return {width:output.width,height:output.height,duration:output.duration};
}
export function studioVideoMatchesReceipt(actual,expected){
  return actual?.width===expected.width&&actual?.height===expected.height&&actual?.duration===expected.duration;
}
