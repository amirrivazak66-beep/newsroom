"""Local-only canary of serial source separation and studio render. No network or bot calls."""
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

import psutil

HERE=Path(__file__).resolve().parent
MIB=1024*1024

class CanaryError(RuntimeError): pass

def bounded(args, cwd, cap_mib, timeout):
    start=time.monotonic()
    env={**os.environ,"OMP_NUM_THREADS":"1","OPENBLAS_NUM_THREADS":"1","MKL_NUM_THREADS":"1"}
    p=subprocess.Popen(args,cwd=cwd,env=env,start_new_session=True,
                       stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    peak=0
    try:
        proc=psutil.Process(p.pid)
        while p.poll() is None:
            rss=0
            try:
                family=[proc,*proc.children(recursive=True)]
            except (psutil.NoSuchProcess,psutil.ZombieProcess):
                family=[]
            for child in family:
                try: rss+=child.memory_info().rss
                except (psutil.NoSuchProcess,psutil.ZombieProcess): pass
            peak=max(peak,rss)
            if rss>=cap_mib*MIB: raise CanaryError("canary_memory_budget")
            if time.monotonic()-start>timeout: raise CanaryError("canary_timeout")
            time.sleep(.025)
        if p.returncode!=0: raise CanaryError("canary_stage_failed")
    except BaseException:
        try: os.killpg(p.pid,signal.SIGKILL)
        except ProcessLookupError: pass
        p.wait()
        raise
    print(json.dumps({"stage":Path(args[0]).name,"elapsed":round(time.monotonic()-start,2),"observed_mib":round(peak/MIB,1)}),flush=True)

def digest(path):
    with path.open("rb") as f: return hashlib.file_digest(f,"sha256").hexdigest()

def canary(root,model,cap_mib):
    root=root.resolve();model=model.resolve()
    out=root/"output.mp4"
    out.unlink(missing_ok=True)
    source=root/"video.mp4"; voice=root/"voice.mp3"
    old={x.name:digest(x) for x in (source,voice)}
    pcm=root/"extracted.wav"
    bed=root/"original-bed.wav"
    bed.unlink(missing_ok=True)
    bounded(["ffmpeg","-v","error","-nostdin","-y","-threads","1","-protocol_whitelist","file",
      "-f","mov","-i","video.mp4","-map","0:a:0","-vn","-t","60","-ac","2","-ar","44100","-c:a","pcm_s16le",str(pcm)],root,cap_mib,35)
    bounded([sys.executable,str(HERE/"bench_original_bed_mdx.py"),str(model),str(pcm),str(bed)],root,cap_mib,480)
    try:
        bounded([sys.executable,__file__,"render",str(root)],root,cap_mib,210)
    except BaseException:
        out.unlink(missing_ok=True)
        raise
    if old!={x.name:digest(x) for x in (source,voice)}:raise CanaryError("inputs_changed")
    if not out.is_file():raise CanaryError("output_missing")

if __name__=="__main__":
    if sys.argv[1]=="render":
        from studio_words import render
        root=Path(sys.argv[2]).resolve()
        meta=json.loads((root/"meta.json").read_text())
        render(root,meta,encode_timeout=120,original_bed_file=root/"original-bed.wav")
    else:
        canary(Path(sys.argv[1]),Path(sys.argv[2]),int(sys.argv[3]))
