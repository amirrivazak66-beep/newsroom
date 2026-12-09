"""GoldLine preview, retaining original audio and using only stored cue timings."""
import math
import re
import subprocess
import studio_words
import subtitle_pilot

MAX_PACKET = subtitle_pilot.MAX_PACKET
TERMINAL = re.compile(r"[.؟!?۔]+(?=[»”')\]]*$)")
TIME = re.compile(subtitle_pilot.STAMP + " --> " + subtitle_pilot.STAMP)


def receive(reader, length, directory):
    return subtitle_pilot.receive(reader, length, directory, preview=True)


def timed_groups(raw, duration):
    srt, _ = subtitle_pilot.clean_srt(raw, preview=True)
    groups = []
    for block in srt.strip().split("\n\n"):
        _, timing, *lines = block.split("\n")
        times = tuple(map(int, TIME.fullmatch(timing).groups()))
        def ms(h, m, s, milli):
            return ((60*h+m)*60+s)*1000+milli
        start = ms(*times[:4])
        end = min(ms(*times[4:]), math.floor(duration*1000))
        words = TERMINAL.sub("", " ".join(lines)).split()
        if not words or any(len(w)>18 or studio_words.BAD.search(w) for w in words):
            raise ValueError("preview word")
        if end-start < 20*len(words):
            raise ValueError("preview cue too dense")
        group, weight, total = [], 0, sum(len(w)+1 for w in words)
        remaining = end-start-20*len(words)
        for i, word in enumerate(words):
            a=start+20*i+remaining*weight//total
            weight+=len(word)+1
            b=start+20*(i+1)+remaining*weight//total
            if len(group)==2 or (group and sum(len(w[0]) for w in group)+len(word)>24):
                groups.append(group)
                group=[]
            group.append([word,a,b])
        if group:
            groups.append(group)
    return {"topic":"general","groups":groups}


def render(directory, end):
    info=studio_words.probe(directory,"input.mp4","mov")
    duration=float(info["format"]["duration"])
    videos=[s for s in info["streams"] if s["codec_type"]=="video"]
    audio=[s for s in info["streams"] if s["codec_type"]=="audio"]
    if len(videos)!=1 or len(audio)!=1 or not 0<duration<=180.5 or end>duration*1000+500:
        raise ValueError("preview source")
    w,h=videos[0]["width"],videos[0]["height"]
    if not (2<=w<=1920 and 2<=h<=1920 and w*h<=2073600 and w%2==h%2==0):
        raise ValueError("preview size")
    meta=timed_groups((directory/"captions.srt").read_bytes(),duration)
    (directory/"captions.ass").write_text(studio_words.captions(meta,duration,preview=True),encoding="utf-8")
    command=["ffmpeg","-v","error","-nostdin","-y","-threads","1","-protocol_whitelist","file","-f","mov","-i","input.mp4",
             "-filter_threads","1","-vf","ass=captions.ass","-map","0:v:0","-map","0:a:0","-c:v","libx264","-threads","1",
             "-preset","ultrafast","-crf","20","-maxrate","2200k","-bufsize","4400k","-pix_fmt","yuv420p","-c:a"]
    command += ["copy"] if audio[0].get("codec_name")=="aac" else ["aac","-b:a","160k"]
    subprocess.run(command+["-movflags","+faststart","output.mp4"],cwd=directory,check=True,timeout=125,
                   stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    out=directory/"output.mp4"
    report=studio_words.probe(directory,"output.mp4","mov")
    if not 0<out.stat().st_size<=subtitle_pilot.MAX_OUTPUT or {s.get("codec_name") for s in report["streams"]}!={"h264","aac"}:
        raise ValueError("preview output")
    return out
