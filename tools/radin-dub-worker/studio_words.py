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
    if not isinstance(meta,dict) or set(meta)!={"topic","groups"} or not isinstance(meta["topic"],str) or meta["topic"] not in TOPICS:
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
    events=[]
    for group in meta["groups"]:
        rows=[group[:2],group[2:]] if len(group)>=3 else [group]
        if max(sum(len(w[0]) for w in row) for row in rows)>27:
            raise ValueError("caption width")
        for i,(_,a,b) in enumerate(group):
            text=[]; k=0
            next_start=group[i+1][1] if i+1<len(group) else b
            b=max(b,next_start)
            for row in rows:
                line=[]
                for word,_,_ in row:
                    line.append((r"{\1c&H0038CFFF&}"+word+r"{\1c&H00FFFFFF&}") if i==k else word)
                    k+=1
                text.append("\u202b"+" ".join(line)+"\u202c")
            msg=r"\N".join(text)
            events.append(f"Dialogue: 0,{stamp(a*timing_scale)},{stamp(b*timing_scale)},Studio,,0,0,0,,{{\\an2\\pos(360,1167)\\xshad0\\yshad10}}"+msg)
    events.append(f"Dialogue: 1,0:00:00.00,{stamp(round(duration*1000))},Studio,,0,0,0,,"+RULE)
    return HEAD+"\n".join(events)+"\n"

def probe(d,name,fmt):
    result=subprocess.run(["ffprobe","-v","error","-f",fmt,"-protocol_whitelist","file","-show_entries",
                           "stream=codec_type,codec_name,width,height:format=duration","-of","json",name],
                          cwd=d,check=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=10)
    return json.loads(result.stdout)

def render(d,meta,*,encode_timeout=100):
    end=validate(meta)
    v=probe(d,"video.mp4","mov"); a=probe(d,"voice.mp3","mp3")
    ds=float(v["format"]["duration"]); da=float(a["format"]["duration"])
    videos=[s for s in v["streams"] if s["codec_type"]=="video"]
    if not 1<=ds<=60 or not 0.4<=da<=90 or len(videos)!=1 or end>da*1000+120: raise ValueError("duration")
    w,h=videos[0]["width"],videos[0]["height"]
    if not (2<=w<=1920 and 2<=h<=1920 and w*h<=2073600 and w%2==h%2==0 and 0.45<=w/h<=0.9):
        raise ValueError("vertical source")
    # Keep the source picture's original cadence and duration. Fit the narration,
    # not the video, and apply the same time map to the word highlighting.
    tempo=max(1.,(da+.08)/ds)
    if tempo>1.55: raise ValueError("narration too long for picture")
    duration=ds
    (d/"captions.ass").write_text(captions(meta,duration,timing_scale=1/tempo),encoding="utf-8")
    radin_score.write(d/"bed.wav",radin_score.score(meta["topic"],duration))
    logo=Path(__file__).with_name("radin-studio-watermark.png")
    # Twice the standard 14% watermark width, using the official transparent PNG.
    logo_width=2*max(16,int(w*.14))
    graph=(f"[3:v]scale={logo_width}:-1,format=rgba,colorchannelmixer=aa=0.75[logo];"
           f"[0:v][logo]overlay=x=main_w-overlay_w-{int(w*.10)}:y={int(h*.07)}:format=auto,"
           "ass=captions.ass,format=yuv420p[v];"
           f"[1:a]atempo={tempo:.8f},aresample=48000,volume=1.28,alimiter=limit=0.85:level=false:latency=true,apad=whole_dur={duration},asplit=2[voice][side];"
           "[2:a]aresample=48000,volume=0.42[bed];[bed][side]sidechaincompress=threshold=0.04:ratio=4:attack=24:release=280[duck];"
           "[voice][duck]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.86:level=false:latency=true[a]")
    subprocess.run(["ffmpeg","-v","error","-nostdin","-y","-threads","1","-protocol_whitelist","file","-f","mov","-i","video.mp4",
                    "-protocol_whitelist","file","-f","mp3","-i","voice.mp3","-protocol_whitelist","file","-f","wav","-i","bed.wav",
                    "-protocol_whitelist","file","-f","image2","-i",str(logo),
                    "-filter_complex_threads","1","-filter_complex",graph,"-map","[v]","-map","[a]","-fps_mode","passthrough","-c:v","libx264","-threads","1",
                    "-preset","ultrafast","-crf","19","-maxrate","2600k","-bufsize","5200k","-pix_fmt","yuv420p","-c:a","aac","-b:a","160k",
                    "-movflags","+faststart","-t",str(duration),"output.mp4"],cwd=d,check=True,timeout=encode_timeout,
                   stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    out=d/"output.mp4"
    report=probe(d,"output.mp4","mov")
    if abs(float(report["format"]["duration"])-ds)>.045: raise ValueError("output duration")
    if not 0<out.stat().st_size<=39*MIB or {s.get("codec_name") for s in report["streams"]}!={"h264","aac"}:
        raise ValueError("output contract")
    return out
