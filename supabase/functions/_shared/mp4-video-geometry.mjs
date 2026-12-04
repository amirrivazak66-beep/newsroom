// Read video geometry from bounded ISO BMFF boxes, never from media sample strings.
export function mp4VideoGeometry(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),tag=at=>String.fromCharCode(...bytes.subarray(at,at+4));
 const boxes=(start,end)=>{const out=[];for(let at=start;at+8<=end;){let size=v.getUint32(at),h=8;if(size===1){if(at+16>end)throw Error('video_geometry_invalid');size=v.getUint32(at+8)*4294967296+v.getUint32(at+12);h=16;}if(size===0)size=end-at;if(!Number.isSafeInteger(size)||size<h||at+size>end)throw Error('video_geometry_invalid');out.push({type:tag(at+4),start:at+h,end:at+size});at+=size;}return out;};
 const child=(b,t)=>boxes(b.start,b.end).find(b=>b.type===t),moov=boxes(0,bytes.length).find(b=>b.type==='moov');if(!moov)throw Error('video_geometry_missing');
 for(const trak of boxes(moov.start,moov.end).filter(b=>b.type==='trak')){
  const mdia=child(trak,'mdia'),hdlr=mdia&&child(mdia,'hdlr');if(!hdlr||hdlr.start+12>hdlr.end||tag(hdlr.start+8)!=='vide')continue;
  const tkhd=child(trak,'tkhd');if(!tkhd)throw Error('video_geometry_missing');const offset=bytes[tkhd.start]===1?88:bytes[tkhd.start]===0?76:-1;if(offset<0||tkhd.start+offset+8>tkhd.end)throw Error('video_geometry_invalid');
  const w=v.getUint32(tkhd.start+offset)/65536,h=v.getUint32(tkhd.start+offset+4)/65536;
  const matrix=tkhd.start+offset-36,a=v.getInt32(matrix)/65536,b=v.getInt32(matrix+4)/65536,c=v.getInt32(matrix+12)/65536,d=v.getInt32(matrix+16)/65536;
  const width=Math.round(Math.abs(a)*w+Math.abs(c)*h),height=Math.round(Math.abs(b)*w+Math.abs(d)*h);
  const minf=child(mdia,'minf'),stbl=minf&&child(minf,'stbl'),stsd=stbl&&child(stbl,'stsd');let codedWidth=null,codedHeight=null,sar=null;
  if(stsd&&stsd.start+8<=stsd.end){const entry=boxes(stsd.start+8,stsd.end)[0];if(entry&&entry.start+78<=entry.end){codedWidth=v.getUint16(entry.start+24);codedHeight=v.getUint16(entry.start+26);const pasp=boxes(entry.start+78,entry.end).find(b=>b.type==='pasp');if(pasp&&pasp.start+8<=pasp.end)sar=[v.getUint32(pasp.start),v.getUint32(pasp.start+4)];}}
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>16384||height>16384)throw Error('video_geometry_invalid');return {width,height,codedWidth,codedHeight,sar};
 }throw Error('video_geometry_missing');
}
export function telegramVideoGeometry(bytes){const {width,height}=mp4VideoGeometry(bytes);return {width,height};}
// A Telegram resize is acceptable; a changed aspect ratio is not.
export function assertTelegramVideoGeometry(video,expected){
 if(!Number.isSafeInteger(video?.width)||!Number.isSafeInteger(video?.height)||video.width<1||video.height<1||Math.abs(video.width*expected.height/(video.height*expected.width)-1)>.01)throw Error('video_telegram_geometry_mismatch');
}
