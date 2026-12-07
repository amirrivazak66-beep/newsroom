import fs from 'node:fs'; import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {localizePhraseBoxes} from '../../supabase/functions/radin-instagram-production/ocr-phrase-geometry.mjs';
import {verifyTextOnlyGraphic} from '../../supabase/functions/radin-instagram-production/foreign-reference-default.mjs';import {execFileSync} from 'node:child_process';
const [src, phrases, fonts, resvg, output]=process.argv.slice(2).map(p=>path.resolve(p));
if(!src||!phrases||!fonts||!resvg||!output)throw Error('usage: source-image aligned-phrases.json fonts-dir resvg-package-dir output-dir');
const {source,translations,protectedRegions,sourceLayout}=JSON.parse(fs.readFileSync(phrases,'utf8'));
if(sourceLayout!=="light-textured-paper"||!Array.isArray(protectedRegions)||protectedRegions.length<1)throw Error('source_recipe_missing');
const dims=execFileSync('identify',['-format','%w %h',src],{encoding:'utf8'}).trim().split(/\s+/).map(Number);
const [W,H]=dims;
if(!Number.isInteger(W)||!Number.isInteger(H)||W<20||H<20||W*H>12e6)throw Error('dimensions');
const {initWasm,Resvg}=await import(pathToFileURL(path.join(resvg,'index.mjs')));
await initWasm(fs.readFileSync(path.join(resvg,'index_bg.wasm')));
const fontBuffers=['Black','Medium','Bold'].map(x=>fs.readFileSync(path.join(fonts,'Vazirmatn-'+x+'.ttf')));
fs.mkdirSync(output,{recursive:true});
process.chdir(output);
const ocrPasses=[11,6].map(m=>execFileSync('tesseract',[src,'stdout','-l','eng','--psm',String(m),'tsv'],{encoding:'utf8',timeout:20000,maxBuffer:2e6}));
const boxes=localizePhraseBoxes({sources:source,translations,ocrPasses,width:W,height:H});
const raster=s=>new Resvg(s,{font:{fontBuffers,defaultFontFamily:'Vazirmatn',loadSystemFonts:false},languages:['fa','en']}).render().asPng();
const esc=s=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
execFileSync('convert',[src,'-depth','8','rgb:original.rgb']);
const pixels=fs.readFileSync('original.rgb'),copy=Buffer.from(pixels);
const k=(x,y)=>(y*W+x)*3, at=(x,y)=>{const a=k(x,y);return [pixels[a],pixels[a+1],pixels[a+2]];};
const mix=(a,b,t)=>a.map((v,i)=>v*(1-t)+b[i]*t);
const safe=(x,y)=>{const a=[];for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const xx=Math.min(W-1,Math.max(0,x+dx)),yy=Math.min(H-1,Math.max(0,y+dy)),p=at(xx,yy);if(p[0]>=204&&p[1]>=179&&p[2]>=149)a.push(p);}
 return a.length?[0,1,2].map(i=>a.reduce((n,x)=>n+x[i],0)/a.length):[238,211,172];};
for(const g of boxes){
 const L=Array.from({length:g.h},(_,i)=>safe(g.x-4,g.y+i)),R=Array.from({length:g.h},(_,i)=>safe(g.x+g.w+4,g.y+i));
 const T=Array.from({length:g.w},(_,i)=>safe(g.x+i,g.y-4)),B=Array.from({length:g.w},(_,i)=>safe(g.x+i,g.y+g.h+4));
 for(let dy=0;dy<g.h;dy++)for(let dx=0;dx<g.w;dx++){
  const x=g.x+dx,y=g.y+dy, a=mix(L[dy],R[dy],dx/(g.w-1)),b=mix(T[dx],B[dx],dy/(g.h-1)),bg=mix(a,b,.55),orig=at(x,y);
  const texture=(at(12+x%36,12+y%36)[1]-203)*.19;
  const edge=Math.min(dx,dy,g.w-1-dx,g.h-1-dy);
  const fade=edge<4&&orig[0]>215&&orig[1]>180?edge/4:1;
  copy.set(mix(orig,bg.map(v=>v+texture),fade).map(v=>Math.max(0,Math.min(255,Math.round(v)))),k(x,y));
 }
}
fs.writeFileSync('cleared.rgb',copy);
execFileSync('convert',['-size',W+'x'+H,'-depth','8','rgb:cleared.rgb','cleared.png']);
function split(t,limit){
 const v=t.split(/\s+/u),lines=[''];for(const word of v){
  const c=(lines.at(-1)+' '+word).trim();if(c.length>limit&&lines.at(-1))lines.push(word);else lines[lines.length-1]=c;
 }return lines;
}
const el=boxes.map(g=>{
 let text=g.translation,max=g.index===1?116:38,min=g.index===1?70:25, size=max, ls;
 for(;size>=min;size--){ls=split(text,Math.max(4,Math.floor(g.w/size/.58)));if(ls.length*size*1.14<=g.h*.94&&ls.length<=(g.index===1?1:3))break;}
 if(size<min)throw Error('phrase_overflow_'+g.index);
 const x=g.x+g.w/2,y=g.y+g.h/2-(ls.length-1)*size*.57+size*.28;
 return `<defs><clipPath id="w${g.index}"><rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}"/></clipPath></defs>`+
  ls.map((l,i)=>`<text x="${x}" y="${y+i*size*1.14}" direction="rtl" clip-path="url(#w${g.index})" text-anchor="middle" font-size="${size}" font-weight="700" fill="${i===0?"#641c1e":"#211814"}">${esc(l)}</text>`).join('');
}).join("");
const b=fs.readFileSync('cleared.png').toString('base64');
fs.writeFileSync('lang-layer.png',raster(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Vazirmatn"><image width="${W}" height="${H}" href="data:image/png;base64,${b}"/>${el}</svg>`));
execFileSync('convert',['lang-layer.png','-depth','8','rgb:layer.rgb']);
const patch=fs.readFileSync('layer.rgb'),exact=Buffer.from(pixels);
for(const g of boxes)for(let y=g.y;y<g.y+g.h;y++)patch.copy(exact,k(g.x,y),k(g.x,y),k(g.x+g.w,y));
fs.writeFileSync('localized.rgb',exact);
execFileSync('convert',['-size',W+'x'+H,'-depth','8','rgb:localized.rgb','localized-quote.png']);
const regions=boxes.map(x=>({...x,id:String(x.index),language:'fa',role:'localized-text'}));
const proof=verifyTextOnlyGraphic({sourceRgb:pixels,localizedRgb:exact,width:W,height:H,regions,expectedTextIds:regions.map(r=>r.id),protectedRegions});
fs.writeFileSync('localization-proof.json',JSON.stringify(proof));
console.log(JSON.stringify(proof));
