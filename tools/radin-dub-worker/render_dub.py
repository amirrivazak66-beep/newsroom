"""Private Radin dub renderer. Preserves the exact, pre-subtitled MP4 video stream."""
from array import array
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
import tempfile
import wave
from radin_score import MAX_VIDEO_SECONDS, RATE, STYLES, SILENT_SUBJECTS, score, write

MAX_BYTES = 39 * 1024 * 1024
MAX_VOICE_SECONDS = 180
HANDOFF_LIMIT = 40 * 1024 * 1024


def call(*args):
    return subprocess.run(args, check=True, timeout=180, capture_output=True).stdout


def video_meta(path):
    if not path.is_file() or not 0 < path.stat().st_size <= MAX_BYTES:
        raise ValueError("invalid_video_size")
    probe = json.loads(call("ffprobe", "-v", "error", "-protocol_whitelist", "file",
        "-show_entries", "format=format_name,duration:stream=codec_type,codec_name,width,height,sample_aspect_ratio,display_aspect_ratio,time_base:stream_side_data=rotation",
        "-of", "json", str(path)))
    rows = [s for s in probe["streams"] if s["codec_type"] == "video"]
    sec = float(probe["format"]["duration"])
    if (len(rows) != 1 or rows[0].get("codec_name") != "h264" or not math.isfinite(sec) or
        not 0 < sec <= MAX_VIDEO_SECONDS or "mp4" not in probe["format"]["format_name"].split(",")):
        raise ValueError("unsupported_source_format")
    video = rows[0]
    if not (0 < video.get("width",0) <= 2160 and 0 < video.get("height",0) <= 3840):
        raise ValueError("unsupported_source_size")
    return video, sec


def pcm(path):
    if not path.is_file() or not 44 <= path.stat().st_size <= RATE*2*181+4096:
        raise ValueError("invalid_voice_size")
    with wave.open(str(path)) as f:
        if f.getnchannels()!=1 or f.getsampwidth()!=2 or f.getframerate()!=RATE or f.getcomptype()!="NONE":
            raise ValueError("invalid_voice_format")
        data=array("h",f.readframes(f.getnframes()))
    if not data or len(data)>RATE*MAX_VOICE_SECONDS or max(abs(x) for x in data)<400:
        raise ValueError("invalid_voice_audio")
    return data


def prepare_timeline(voice, duration, anchors=None):
    if not math.isfinite(duration) or not 0 < duration <= MAX_VIDEO_SECONDS:
        raise ValueError("invalid_duration")
    frames=round(duration*RATE)
    if not len(voice) or len(voice)>frames:
        raise ValueError("voice_needs_shorter_script")
    if anchors is None:
        if frames-len(voice)>2.0*RATE:
            raise ValueError("review_timeline_required")
        return voice+array("h",[0])*(frames-len(voice))
    if not isinstance(anchors,list) or not 1<=len(anchors)<=80:
        raise ValueError("invalid_anchors")
    prepared=array("h",[0])*frames
    prev_in=prev_out=0
    for cue in anchors:
        if not isinstance(cue,dict) or set(cue)!={"start","end","at"} or any(
           type(cue[k]) not in (int,float) or not math.isfinite(cue[k]) or cue[k]<0 for k in ("start","end","at")):
            raise ValueError("invalid_anchors")
        start,end,at=(round(cue[k]*RATE) for k in ("start","end","at"))
        stop=at+end-start
        if start!=prev_in or not start<end<=len(voice) or at<prev_out or stop>frames:
            raise ValueError("timeline_would_discard_or_overlap_speech")
        if start and at!=prev_out:
            # Leave every input sample intact; only insert gaps at quiet edit boundaries.
            # Test a short neighborhood instead of a zero crossing.
            edge=voice[max(0,start-96):min(len(voice),start+96)]
            if max(abs(x) for x in edge)>1500:
                raise ValueError("timeline_cut_not_quiet")
        prepared[at:stop]=voice[start:end]
        prev_in,prev_out=end,stop
    if prev_in!=len(voice):
        raise ValueError("timeline_would_discard_or_overlap_speech")
    return prepared


def track_hash(path):
    return call("ffmpeg","-v","error","-nostdin","-protocol_whitelist","file","-i",str(path),
                "-map","0:v:0","-c","copy","-f","hash","-hash","sha256","-").strip()


def video_packet_timing(path):
    return call("ffprobe", "-v", "error", "-protocol_whitelist", "file",
                "-select_streams", "v:0", "-show_entries", "packet=pts,dts,duration",
                "-of", "csv=p=0", str(path))


def render(video, voice, output, topic="general", seed=7, anchors=None, no_music=False):
    if output.suffix.lower()!=".mp4" or output.exists():
        raise ValueError("invalid_output_path")
    pictures,duration=video_meta(video)
    aligned=prepare_timeline(pcm(voice),duration,anchors)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        tmp=Path(temp);dub=tmp/"voice.wav"; staged=tmp/"dub.mp4"
        write(dub,aligned)
        args=["ffmpeg","-v","error","-nostdin","-copyts","-protocol_whitelist","file","-i",str(video),
              "-protocol_whitelist","file","-i",str(dub)]
        if no_music or topic in SILENT_SUBJECTS:
            args += ["-map","0:v:0","-map","1:a:0"]
        else:
            bed=tmp/"original-score.wav";write(bed,score(topic,duration,seed))
            args += ["-protocol_whitelist","file","-i",str(bed),"-filter_complex",
                "[1:a]asplit=2[voice][side];[2:a]volume=1.2[bed];[bed][side]sidechaincompress=threshold=0.063:ratio=2.5:attack=18:release=240[duck];[voice][duck]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.96:level=false[a]",
                "-map","0:v:0","-map","[a]"]
        timescale = pictures["time_base"].split("/")[1]
        args += ["-c:v","copy","-video_track_timescale",timescale,
                 "-c:a","aac","-b:a","128k","-movflags","+faststart",
                 "-map_metadata","-1","-map_chapters","-1",str(staged)]
        call(*args)
        geometry,actual=video_meta(staged)
        digest=track_hash(video)
        if (geometry != pictures or round(abs(actual - duration), 6) > .12 or digest != track_hash(staged) or
                video_packet_timing(video) != video_packet_timing(staged)):
            raise ValueError("video_changed")
        if staged.stat().st_size>HANDOFF_LIMIT:
            raise ValueError("oversized_delivery")
        ffout=json.loads(call("ffprobe","-v","error","-show_entries","stream=codec_type","-of","json",str(staged)))
        if sorted(s["codec_type"] for s in ffout["streams"])!=["audio","video"]:
            raise ValueError("bad_output_tracks")
        call("ffmpeg","-v","error","-nostdin","-i",str(staged),"-map","0:a:0","-f","null","-")
        os.link(staged,output)
        with output.open("rb") as file:
            final_digest=hashlib.file_digest(file,"sha256").hexdigest()
        return {"seconds":actual,"bytes":output.stat().st_size,"video_sha256":digest.decode().split("=")[1],
                "mp4_sha256":final_digest}


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--video",type=Path,required=True)
    cli.add_argument("--voice",type=Path,required=True)
    cli.add_argument("--output",type=Path,required=True)
    cli.add_argument("--topic",choices=sorted(set(STYLES)|SILENT_SUBJECTS),default="general")
    cli.add_argument("--seed",type=int,default=7)
    cli.add_argument("--anchors",type=Path)
    cli.add_argument("--no-music",action="store_true")
    opts=cli.parse_args()
    if opts.anchors and opts.anchors.stat().st_size>16000:
        raise ValueError("invalid_anchors")
    print(json.dumps(render(opts.video.resolve(),opts.voice.resolve(),opts.output.resolve(),opts.topic,opts.seed,
        json.loads(opts.anchors.read_text()) if opts.anchors else None,opts.no_music)))
