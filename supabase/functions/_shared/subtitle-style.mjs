import {subtitleOutputPath} from './video-layout.mjs';
export const SUBTITLE_STYLE_DEFAULT=Object.freeze({color:'#FFFFFF',background:'#000000',opacity:100,size:32,font:'bold',position:'bottom'});
export function subtitleStyle(input={}){
 const s={...SUBTITLE_STYLE_DEFAULT,...input};
 if(Object.keys(s).some(k=>!Object.hasOwn(SUBTITLE_STYLE_DEFAULT,k)&&!['theme','motion'].includes(k))||!/^#[0-9A-F]{6}$/i.test(s.color)||!/^#[0-9A-F]{6}$/i.test(s.background)||![0,35,65,85,100].includes(s.opacity)||![24,32,40,56,64,80].includes(s.size)||!['bold','regular'].includes(s.font)||!['bottom','middle'].includes(s.position))throw Error('subtitle_style_invalid');if(s.theme!==undefined&&!['plain','gold','red','blue','light'].includes(s.theme)||s.motion!==undefined&&!['none','fade'].includes(s.motion))throw Error('subtitle_style_invalid');s.opacity=100;if(s.motion!==undefined)s.motion='none';return s;
}
export function subtitleEditedContent(job){
 const lines=job.subtitle_edits?.lines||job.translation?.lines_fa,segments=job.subtitle_edits?.segments||job.transcript?.segments;
 if(!Array.isArray(lines)||!Array.isArray(segments)||lines.length!==segments.length||!lines.length||lines.length>160)throw Error('subtitle_segments_invalid');
 let end=0;segments.forEach((s,i)=>{if(!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<end||s.end<=s.start||s.end>Math.min(181,Number(job.duration)||181)||typeof lines[i]!=='string'||!lines[i].trim()||lines[i].length>240||/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(lines[i]))throw Error('subtitle_segments_invalid');end=s.end;});return {lines:lines.map(s=>s.trim().replace(/\s+/g,' ')),segments};
}
export function subtitleStyledPath(job){return Number(job.style_revision)>0?'subtitles/'+job.id+'/style-'+Number(job.style_revision)+'.mp4':subtitleOutputPath(job.id);}

export const SUBTITLE_PRESETS=Object.freeze({
 plain:{...SUBTITLE_STYLE_DEFAULT,theme:'plain',motion:'none'},
 gold:{color:'#FFFFFF',background:'#181D25',opacity:100,size:80,font:'bold',position:'bottom',theme:'gold',motion:'none'},
 red:{color:'#FFFFFF',background:'#171A20',opacity:100,size:80,font:'bold',position:'bottom',theme:'red',motion:'none'},
 blue:{color:'#FFFFFF',background:'#17243A',opacity:100,size:80,font:'bold',position:'bottom',theme:'blue',motion:'none'},
 light:{color:'#101C35',background:'#FAF8F3',opacity:100,size:80,font:'bold',position:'bottom',theme:'light',motion:'none'}
});
