import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
const run=promisify(execFile);
const check=async path=>JSON.parse((await run('ffprobe',['-v','error','-show_entries','stream=codec_type,codec_name,duration,width,height:format=duration','-of','json',path],{timeout:15000,maxBuffer:16000})).stdout);
/** Reuse the burned-in Persian subtitles and visual framing, replacing only the audio.
 * The underlying original/subtitled preview is never overwritten.
 */
export async function muxPersianNarration({subtitledMp4,narrationWav,outputMp4}){
 const [video,audio,out]=[subtitledMp4,narrationWav,outputMp4].map(p=>resolve(p));
 if(out===video||out===audio||!out.endsWith('.mp4')||!video.endsWith('.mp4')||!audio.endsWith('.wav'))throw Error('narration_mux_invalid_paths');
 const prior=await check(video), track=prior.streams.find(x=>x.codec_type==='video');
 const wave=await check(audio), duration=Number(prior.format.duration), speech=Number(wave.format.duration);
 if(!track||!wave.streams.some(x=>x.codec_type==='audio')||!Number.isFinite(speech)||!Number.isFinite(duration)||duration>180.1||duration<=0||Math.abs(speech-duration)>.12)
   throw Error('narration_mux_duration_mismatch');
 await run('ffmpeg',['-n','-nostdin','-v','error','-i',video,'-i',audio,'-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','128k','-movflags','+faststart',out],{timeout:60000,maxBuffer:64000});
 const after=await check(out), last=after.streams.find(x=>x.codec_type==='video');
 if(!last||last.width!==track.width||last.height!==track.height||last.codec_name!==track.codec_name||
    !after.streams.some(x=>x.codec_type==='audio'&&x.codec_name==='aac')||Math.abs(Number(after.format.duration)-duration)>.12)
   throw Error('narration_mux_output_invalid');
 return {output:out,duration,width:last.width,height:last.height,containsNarration:true};
}
