from studio_original_bed import prepare_original_bed, _wav
"""Private studio renderer: accept timing data, never ASS or commands."""
import json, math, re, struct, subprocess
from pathlib import Path
import radin_score
MIB=1024*1024
MAX_VIDEO=20*MIB
MAX_VOICE=2*MIB
MAX_META=48*1024
MAX_PACKET=MAX_VIDEO+MAX_VOICE+MAX_META+8
TOPICS=frozenset(radin_score.STYLES)|radin_score.SILENT_SUBJECTS
HEAD="""[Script Info]
ScriptType: v4.00+
PlayResX: 720
PlayResY: 1280
ScaledBorderAndShadow: yes
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Studio,Noto Sans Arabic,112,&H00FFFFFF,&H0038CFFF,&H00000000,&H4A000000,-1,0,0,0,100,100,0,0,1,9,10,2,45,45,115,-1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
RULE=r"{\an7\pos(286,1195)\p1\bord0\shad0\1c&H0038CFFF&\alpha&H20&\fad(100,160)}m 3 0 l 145 0 b 149 0 149 5 145 5 l 3 5 b -1 5 -1 0 3 0"
BAD=re.compile(r"[{}\\<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\s]")
def validate(meta, preview=False):
    if not isinstance(meta,dict) or set(meta) not in ({"topic","groups"},{"topic","groups","speech"}) or not isinstance(meta["topic"],str) or meta["topic"] not in TOPICS:
        raise ValueError("metadata")
    prior=0; count=0
    groups=meta["groups"]
    if not isinstance(groups,list) or not 1<=len(groups)<=(600 if preview else 100): raise ValueError("groups")
    for group in groups:
        if not isinstance(group,list) or not 1<=len(group)<=5: raise ValueError("group")
        for word in group:
            if not isinstance(word,list) or len(word)!=3: raise ValueError("word")
            text,start,end=word; count+=1
            if (not isinstance(text,str) or not 1<=len(text)<=18 or BAD.search(text)
                or type(start)!=int or type(end)!=int or not prior<=start<end<=(180500 if preview else 90000) or end-start<20):
                raise ValueError("timing")
            prior=end
    if count>(1200 if preview else 300): raise ValueError("words")
    speech=meta.get("speech")
    if speech is not None:
        if not isinstance(speech,list) or not 1<=len(speech)<=70: raise ValueError("speech")
        last_audio_end=last_target_end=-1
        for cue in speech:
            if not isinstance(cue,list) or len(cue)!=4 or any(type(value)!=int for value in cue):
                raise ValueError("speech cue")
            audio_start,audio_end,target_start,target_end=cue
            if (not 0<=audio_start<audio_end<=90000 or audio_end-audio_start<20 or
                not 0<=target_start<target_end<=60000 or target_start<last_target_end or
                audio_start<last_audio_end):
                raise ValueError("speech timing")
            last_audio_end,last_target_end=audio_end,target_end
    return prior

def read_exact(reader,n):
    b=reader.read(n)
    if len(b)!=n: raise ValueError("truncated")
    return b

def receive(reader,length,d):
    if not 16<=length<=MAX_PACKET: raise ValueError("packet length")
    meta_n,voice_n=struct.unpack(">II",read_exact(reader,8))
    video_n=length-8-meta_n-voice_n
    if not (1<=meta_n<=MAX_META and 1000<=voice_n<=MAX_VOICE and 32<=video_n<=MAX_VIDEO):
        raise ValueError("file length")
    meta=json.loads(read_exact(reader,meta_n)); validate(meta)
    for name,left in (("voice.mp3",voice_n),("video.mp4",video_n)):
        with (d/name).open("wb") as target:
            for_dummy=read_exact(reader,12); left-=12
            if name=="video.mp4" and for_dummy[4:8]!=b"ftyp": raise ValueError("mp4")
            if name=="voice.mp3" and for_dummy[:3]!=b"ID3" and not(for_dummy[0]==255 and for_dummy[1]&224==224): raise ValueError("mp3")
            target.write(for_dummy)
            while left:
                chunk=read_exact(reader,min(65536,left)); target.write(chunk); left-=len(chunk)
    return meta

def stamp(ms):
    cs=round(ms/10)
    return f"{cs//360000}:{cs//6000%60:02}:{cs//100%60:02}.{cs%100:02}"

def captions(meta,duration,preview=False,*,timing_scale=1.):
    validate(meta,preview)
    def shifted(ms): return ms*timing_scale
    events=[]
    for group in meta["groups"]:
        rows=[group[:2],group[2:]] if len(group)>=3 else [group]
        if max(sum(len(w[0]) for w in row) for row in rows)>27:
            raise ValueError("caption width")
        for i,(_,a,b) in enumerate(group):
            a,b=shifted(a),shifted(b)
            text=[]; k=0
            next_start=shifted(group[i+1][1]) if i+1<len(group) else b
            b=max(b,next_start)
            for row in rows:
                line=[]
                for word,_,_ in row:
                    line.append((r"{\1c&H0038CFFF&}"+word+r"{\1c&H00FFFFFF&}") if i==k else word)
                    k+=1
                text.append("\u202b"+" ".join(line)+"\u202c")
            msg=r"\N".join(text)
            events.append(f"Dialogue: 0,{stamp(a)},{stamp(b)},Studio,,0,0,0,,{{\\an2\\pos(360,1167)\\xshad0\\yshad10}}"+msg)
    events.append(f"Dialogue: 1,0:00:00.00,{stamp(round(duration*1000))},Studio,,0,0,0,,"+RULE)
    return HEAD+"\n".join(events)+"\n"

def narration_tempo(voice_duration,source_duration):
    if (not math.isfinite(voice_duration) or not math.isfinite(source_duration) or
        voice_duration<=0 or source_duration<=0 or voice_duration>90 or source_duration>60):
        raise ValueError("narration cannot fit source duration")
    # Keep the approved TTS voice at the exact generated pace.
    return 1.0

def narration_audio_filter(meta,voice_duration,source_duration):
    validate(meta)
    narration_tempo(voice_duration,source_duration)
    speech=meta.get("speech")
    if not speech:
        if voice_duration>source_duration+.12:
            raise ValueError("narration cannot fit source duration")
        return "[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[voice_timeline]",[]
    if speech[-1][3]>round(source_duration*1000)+2:
        raise ValueError("source speech timing exceeds video")
    timeline=[]; cursor=0
    for index,(audio_start,audio_end,target_start,target_end) in enumerate(speech):
        next_start=speech[index+1][2] if index+1<len(speech) else round(source_duration*1000)
        duration=audio_end-audio_start
        if audio_end>voice_duration*1000+120 or target_start<cursor or target_start+duration>next_start:
            raise ValueError("narration line does not fit source dialogue window")
        timeline.append((audio_start,audio_end,target_start,duration))
        cursor=target_start+duration
    outputs=len(timeline)
    labels="".join(f"[voice_src{i}]" for i in range(outputs))
    filters=[f"[1:a]asplit={outputs}{labels}"]
    parts=[]; cursor=0
    for index,(audio_start,audio_end,target_start,duration) in enumerate(timeline):
        gap=target_start-cursor
        if gap:
            filters.append(f"anullsrc=r=48000:cl=stereo:d={gap/1000:.3f}[voice_gap{index}]")
            parts.append(f"[voice_gap{index}]")
        filters.append(f"[voice_src{index}]atrim=start={audio_start/1000:.3f}:end={audio_end/1000:.3f},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[voice_seg{index}]")
        parts.append(f"[voice_seg{index}]")
        cursor=target_start+duration
    filters.append("".join(parts)+f"concat=n={len(parts)}:v=0:a=1[voice_timeline]")
    return ";".join(filters),timeline

def probe(d,name,fmt):
    result=subprocess.run(["ffprobe","-v","error","-f",fmt,"-protocol_whitelist","file","-show_entries",
                           "stream=codec_type,codec_name,width,height:format=duration","-of","json",name],
                          cwd=d,check=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=10)
    return json.loads(result.stdout)

# Normalized from the approved 720x1280 sample: 174px visible logo, 12px right, 8px top.
CORNER_CROP="crop=1222:1110:41:110:exact=1"
CORNER_SCAN=(64,58)
MAX_SCAN_FRAMES=7200

def corner_geometry(w,h):
    width=2*max(8,round(w*174/1440))
    height=2*max(8,round(width*1110/2444))
    return width,height,max(2,round(w*12/720)),max(2,round(h*8/1280))

def collapse_conflicts(blocked,count,pad=2):
    intervals=[]
    for i in blocked:
        lo,hi=max(0,i-pad),min(count-1,i+pad)
        if intervals and lo<=intervals[-1][1]+1:
            intervals[-1]=(intervals[-1][0],hi)
        else:
            intervals.append((lo,hi))
    return intervals

def corner_protection(d,logo,w,h,placement):
    # Analyze only the small overlay rectangle, never call OCR or another provider.
    # Preserve the surrounding picture and prefer hiding the logo to masking a bright foreground.
    lw,lh,right,top=placement
    sw,sh=CORNER_SCAN
    scale=f"scale={sw}:{sh}:flags=area"
    def raw(path,fmt,filters,limit,pix,timeout):
        return subprocess.check_output(["ffmpeg","-v","error","-nostdin","-threads","1",
            "-filter_threads","1","-protocol_whitelist","file","-f",fmt,"-i",str(path),
            "-vf",filters,"-map","0:v:0","-frames:v",str(limit),"-fps_mode","passthrough",
            "-pix_fmt",pix,"-f","rawvideo","-"],cwd=d,timeout=timeout,stderr=subprocess.DEVNULL)
    alpha=raw(logo,"image2",f"{CORNER_CROP},{scale},format=rgba,alphaextract",1,"gray",8)
    if len(alpha)!=sw*sh: raise ValueError("studio logo mask")
    used=[3*i for i,value in enumerate(alpha) if value>=48]
    if not used: raise ValueError("studio logo empty")
    frames=raw("video.mp4","mov",f"crop={lw}:{lh}:{w-right-lw}:{top}:exact=1,{scale}",
               MAX_SCAN_FRAMES+1,"rgb24",45)
    frame_size=sw*sh*3
    count,partial=divmod(len(frames),frame_size)
    if partial or not 1<=count<=MAX_SCAN_FRAMES: raise ValueError("studio logo scan limits")
    blocked=[]
    for i in range(count):
        off=i*frame_size
        hits=0
        for p in used:
            q=off+p
            if frames[q]>=128 or frames[q+1]>=128 or frames[q+2]>=128:
                hits+=1
                if hits>=2:
                    blocked.append(i)
                    break
    return collapse_conflicts(blocked,count)

def render(d,meta,*,encode_timeout=100,original_bed_models=None,original_bed_file=None,progress=None):
    def stage(name):
        if progress is not None: progress(name)
    stage("input_validation")
    end=validate(meta)
    v=probe(d,"video.mp4","mov"); a=probe(d,"voice.mp3","mp3")
    ds=float(v["format"]["duration"]); da=float(a["format"]["duration"])
    videos=[s for s in v["streams"] if s["codec_type"]=="video"]
    if not 1<=ds<=60 or not 0.4<=da<=90 or len(videos)!=1 or end>da*1000+120: raise ValueError("duration")
    w,h=videos[0]["width"],videos[0]["height"]
    if not (2<=w<=1920 and 2<=h<=1920 and w*h<=2073600 and w%2==h%2==0 and 0.45<=w/h<=0.9):
        raise ValueError("vertical source")
    # Keep source cadence, duration, and TTS pace. Place each approved Persian
    # line inside the corresponding original dialogue window; cues use that map.
    voice_filter,timeline=narration_audio_filter(meta,da,ds)
    duration=ds
    stage("caption_prepare")
    (d/"captions.ass").write_text(captions(meta,duration),encoding="utf-8")
    if original_bed_file is not None:
        stage("original_bed_validate")
        if original_bed_models is not None or original_bed_file != d/"original-bed.wav":
            raise ValueError("original bed selection")
        _wav(original_bed_file,duration)
        import shutil
        stage("original_bed_copy")
        shutil.copyfile(original_bed_file,d/"bed.wav")
    elif original_bed_models is not None:
        prepare_original_bed(d,duration,models=original_bed_models)
    else:
        radin_score.write(d/"bed.wav",radin_score.score(meta["topic"],duration))
    bed_gain=0.72 if original_bed_file is not None or original_bed_models is not None else 0.42
    logo=Path(__file__).with_name("radin-studio-watermark.png")
    placement=corner_geometry(w,h)
    logo_width,logo_height,right,top=placement
    stage("logo_preflight")
    protected=corner_protection(d,logo,w,h,placement)
    # Position is fixed; a busy corner temporarily hides the logo rather than covering text.
    protection=":enable='not("+"+".join(f"between(n,{a},{b})" for a,b in protected)+")'" if protected else ""
    graph=(f"[3:v]{CORNER_CROP},scale={logo_width}:{logo_height},format=rgba,colorchannelmixer=aa=0.75[logo];"
           f"[0:v][logo]overlay=x=main_w-overlay_w-{right}:y={top}:format=auto{protection},"
           "ass=captions.ass,format=yuv420p[v];"
           f"{voice_filter};[voice_timeline]volume=1.28,alimiter=limit=0.85:level=false:latency=true,apad=whole_dur={duration},asplit=2[voice][side];"
           f"[2:a]aresample=48000,volume={bed_gain}[bed];[bed][side]sidechaincompress=threshold=0.04:ratio=4:attack=24:release=280[duck];"
           "[voice][duck]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.86:level=false:latency=true[a]")
    stage("encode")
    subprocess.run(["ffmpeg","-v","error","-nostdin","-y","-threads","1","-protocol_whitelist","file","-f","mov","-i","video.mp4",
                    "-protocol_whitelist","file","-f","mp3","-i","voice.mp3","-protocol_whitelist","file","-f","wav","-i","bed.wav",
                    "-protocol_whitelist","file","-f","image2","-i",str(logo),
                    "-filter_complex_threads","1","-filter_complex",graph,"-map","[v]","-map","[a]","-fps_mode","passthrough","-c:v","libx264","-threads","1",
                    "-preset","ultrafast","-crf","19","-maxrate","2600k","-bufsize","5200k","-pix_fmt","yuv420p","-c:a","aac","-b:a","160k",
                    "-movflags","+faststart","-t",str(duration),"output.mp4"],cwd=d,check=True,timeout=encode_timeout,
                   stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    out=d/"output.mp4"
    stage("output_validation")
    report=probe(d,"output.mp4","mov")
    if abs(float(report["format"]["duration"])-ds)>.045: raise ValueError("output duration")
    if not 0<out.stat().st_size<=39*MIB or {s.get("codec_name") for s in report["streams"]}!={"h264","aac"}:
        raise ValueError("output contract")
    return out

