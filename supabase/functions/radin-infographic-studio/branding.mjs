export const INFOGRAPHIC_BRANDING_VERSION='radin-infographic-footer-v2';
export function infographicBrandPixels(image,logo,contacts){
 if(!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<64||image.width>2048||image.height<64||image.height>4096||image.width*image.height>8e6||image.data.length!==image.width*image.height*4)throw Error('infographic_brand_image_invalid');
 if(logo.depth!==8||logo.channels!==4||logo.width*logo.height>1048576||logo.data.length!==logo.width*logo.height*4)throw Error('infographic_brand_logo_invalid');
 let left=logo.width,top=logo.height,right=-1,bottom=-1;
 for(let y=0;y<logo.height;y++)for(let x=0;x<logo.width;x++)if(logo.data[(y*logo.width+x)*4+3]>16){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
 if(right<left)throw Error('infographic_brand_logo_empty');
 const footer=Math.max(48,Math.round(image.width*.125)),margin=Math.max(8,Math.round(image.width*.022)),width=image.width,height=image.height+footer,data=new Uint8Array(width*height*4);
 data.set(image.data);for(let i=image.data.length;i<data.length;i+=4){data[i]=11;data[i+1]=21;data[i+2]=40;data[i+3]=255;}
 const scale=Math.min((width*.18)/(right-left+1),(footer-margin*2)/(bottom-top+1)),lw=Math.max(1,Math.round((right-left+1)*scale)),lh=Math.max(1,Math.round((bottom-top+1)*scale)),ox=width-margin-lw,oy=image.height+Math.floor((footer-lh)/2);
 for(let y=0;y<lh;y++)for(let x=0;x<lw;x++){
  const sx=left+(x+.5)/scale-.5,sy=top+(y+.5)/scale-.5,ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
  let alpha=0;const color=[0,0,0];
  for(const [dx,dy,w] of [[0,0,(1-fx)*(1-fy)],[1,0,fx*(1-fy)],[0,1,(1-fx)*fy],[1,1,fx*fy]]){const px=Math.max(left,Math.min(right,ix+dx)),py=Math.max(top,Math.min(bottom,iy+dy)),i=(py*logo.width+px)*4,a=logo.data[i+3]/255*w;alpha+=a;for(let c=0;c<3;c++)color[c]+=logo.data[i+c]*a;}
  const i=((oy+y)*width+ox+x)*4;for(let c=0;c<3;c++)data[i+c]=Math.round(color[c]+data[i+c]*(1-alpha));
 }
 if(contacts){
  if(contacts.channels!==4||contacts.depth!==8||contacts.data.length!==contacts.width*contacts.height*4)throw Error('infographic_contacts_invalid');
  const available=ox-margin*2,cs=Math.min(available/contacts.width,footer/contacts.height),cw=Math.round(contacts.width*cs),ch=Math.round(contacts.height*cs),cx=margin,cy=image.height+Math.floor((footer-ch)/2);
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){const si=(Math.min(contacts.height-1,Math.floor(y/cs))*contacts.width+Math.min(contacts.width-1,Math.floor(x/cs)))*4,di=((cy+y)*width+cx+x)*4,a=contacts.data[si+3]/255;for(let c=0;c<3;c++)data[di+c]=Math.round(contacts.data[si+c]*a+data[di+c]*(1-a));}
 }
 return {width,height,data,brandingVersion:INFOGRAPHIC_BRANDING_VERSION,logoBounds:{x:ox,y:oy,width:lw,height:lh}};
}
