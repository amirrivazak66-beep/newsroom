"""Access-controlled Render stages for a cached original music bed (draft)."""
import math
import os
from pathlib import Path
import re
import tempfile

import studio_async as transport
import studio_words
from studio_original_bed import _wav

HERE=Path(__file__).resolve().parent
BUCKET="radin-studio-original-beds"
BED_NAME="original-bed.wav"
BED_CAP=12*1024*1024
MEMORY_CAP_MIB=365
MODEL_PYTHON=Path("/app/mdx/bin/python")

def settings():
    # An unconfigured image never starts the separator or substitutes music.
    model=Path("/app/models/mdx64.onnx")
    if os.environ.get("RADIN_STUDIO_ORIGINAL_BED")!="1" or not model.is_file() or not MODEL_PYTHON.is_file():
        return None
    return model

def validate(data):
    if not isinstance(data,dict) or set(data)!={"video","destination","key"}:
        raise ValueError("bed request")
    key=data["key"]
    actor=transport.KEY.fullmatch(key) if isinstance(key,str) else None
    if not actor:
        raise ValueError("bed job key")
    origin=re.escape(transport.ROOT+"/sign/instagram-imports/")
    source=transport.signed_target(data["video"],origin+r"(?:ig|tg)/"+actor[1]+r"/(?:[A-Za-z0-9_-]+/){0,3}[A-Za-z0-9_-][A-Za-z0-9_.-]*\.mp4")
    dest=transport.signed_target(data["destination"],re.escape(transport.ROOT+"/upload/sign/"+BUCKET+"/"+key+"/"+BED_NAME))
    return source,dest

def mix_target(url,key):
    return transport.signed_target(url,re.escape(transport.ROOT+"/sign/"+BUCKET+"/"+key+"/"+BED_NAME))

def run(validated):
    from studio_bed_canary import bounded
    source,dest=validated
    model=settings()
    if model is None: raise transport.RenderStageError("original_bed_unavailable")
    with tempfile.TemporaryDirectory(prefix="radin-original-bed-") as directory:
        root=Path(directory)
        with transport.stage("original_bed_source"):
            with (root/"video.mp4").open("wb") as target:
                transport.read_into(source,target,studio_words.MAX_VIDEO)
            duration=float(studio_words.probe(root,"video.mp4","mov")["format"]["duration"])
            if not math.isfinite(duration) or not 1<=duration<=60:
                raise ValueError("source duration")
        with transport.stage("original_bed_separate"):
            bounded(["ffmpeg","-v","error","-nostdin","-y","-threads","1","-protocol_whitelist","file",
                    "-f","mov","-i","video.mp4","-map","0:a:0","-vn","-af","apad=whole_dur="+str(duration),
                    "-t",str(duration),"-ac","2","-ar","44100","-c:a","pcm_s16le","input.wav"],
                    root,MEMORY_CAP_MIB,40)
            bounded([str(MODEL_PYTHON),str(HERE/"bench_original_bed_mdx.py"),str(model),
                    str(root/"input.wav"),str(root/BED_NAME)],root,MEMORY_CAP_MIB,480)
            _wav(root/BED_NAME,duration)
        with transport.stage("original_bed_upload"):
            transport.upload(dest,root/BED_NAME,"audio/wav")
