import {session,request,text,listen} from './audition.mjs';
const ok=(b)=>{if(!b)throw Error("assertion failed")};
const errors=(fn,msg)=>{try{fn()}catch(e){if(e.message===msg)return;throw e;}throw Error("expected error");}
const evt=(type,props={})=>({type,response_id:"r",content_index:0,output_index:0,...props});
const done=(status="completed",output_tokens=85,input_tokens=100)=>({type:"response.done",response:{id:"r",status,usage:{input_tokens,output_tokens}}});
function get(said=text){
const a=listen(()=>String.fromCharCode(0).repeat(48000));
a({type:"response.created",response:{id:"r"}});
a(evt("response.output_audio.delta",{event_id:"d",delta:"unit-mock"}));
a(evt("response.output_audio.done"));a(evt("response.output_audio_transcript.done",{transcript:said}));return a;
}
ok(session.session.audio.output.voice==="cedar"&&request.response.max_output_tokens===512);
let a=get();let out=a(done());ok(out.seconds===1&&out.wav.length===48044&&out.conservativeUSD<.02);
ok(a(done())===null);
errors(()=>get("متن ناقص")(done()),"audition_requires_review");
errors(()=>get()(done("incomplete")),"audition_requires_review");
errors(()=>get()(done("completed",700)),"audition_usage_unknown");
errors(()=>get()(done("completed",85,50000)),"over_estimated_ceiling");
errors(()=>listen()(evt("response.output_audio.delta",{event_id:"x",delta:"x"})),"ambiguous_response");
