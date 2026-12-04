import jpeg from 'npm:jpeg-js@0.4.4';
import {decode as decodePng} from 'npm:fast-png@6.4.0';
import {infographicBrandPixels,INFOGRAPHIC_BRANDING_VERSION} from './branding.mjs';
import {RADIN_INFOGRAPHIC_LOGO_BASE64,RADIN_INFOGRAPHIC_CONTACTS_BASE64} from './radin-logo.mjs';
const marker=new TextEncoder().encode(INFOGRAPHIC_BRANDING_VERSION);
export function renderRadinInfographic(bytes:Uint8Array){
 if(bytes.length>8*1024*1024||bytes[0]!==255||bytes[1]!==216)throw Error('infographic_brand_image_invalid');
 if(bytes[2]===255&&bytes[3]===254&&bytes[4]*256+bytes[5]===marker.length+2&&marker.every((v,i)=>bytes[6+i]===v))return {bytes,version:INFOGRAPHIC_BRANDING_VERSION};
 const image=jpeg.decode(bytes,{useTArray:true,maxResolutionInMP:8,maxMemoryUsageInMB:96}),logo=decodePng(Uint8Array.from(atob(RADIN_INFOGRAPHIC_LOGO_BASE64),c=>c.charCodeAt(0)));
 if(bytes[2]===255&&bytes[3]===254&&new TextDecoder().decode(bytes.subarray(6,4+bytes[4]*256+bytes[5]))==='radin-infographic-footer-v1'){image.height-=Math.max(48,Math.round(image.width*.125));image.data=image.data.subarray(0,image.width*image.height*4);}
 const contacts=decodePng(Uint8Array.from(atob(RADIN_INFOGRAPHIC_CONTACTS_BASE64),c=>c.charCodeAt(0)));
 const composed=infographicBrandPixels(image,logo,contacts),encoded=jpeg.encode(composed,95).data,output=new Uint8Array(encoded.length+marker.length+4);
 output.set(encoded.subarray(0,2));output.set([255,254,0,marker.length+2],2);output.set(marker,6);output.set(encoded.subarray(2),6+marker.length);
 return {bytes:output,version:INFOGRAPHIC_BRANDING_VERSION};
}
