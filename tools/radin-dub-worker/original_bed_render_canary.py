"""One-shot private synthetic canary. No production library, payment or Telegram access."""
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import tempfile
import threading
import time

from studio_bed_canary import bounded, canary
from studio_words import probe

MODEL=Path("/app/models/mdx64.onnx")
TOKEN=os.environ.get("RADIN_CANARY_TOKEN","")
STATUS={"state":"starting"}
TEST_SECONDS=37
CAP_MIB=365

def usage_from_container():
    for path in ("/sys/fs/cgroup/memory.peak","/sys/fs/cgroup/memory/memory.max_usage_in_bytes"):
        try:
            v=int(Path(path).read_text().strip())
            if v>=1048576:return round(v/1048576,1)
        except (OSError,ValueError):
            pass
    return None

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*_): pass
    def reply(self,status,data):
        body=json.dumps(data).encode("ascii")
        self.send_response(status)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.end_headers();self.wfile.write(body)
    def do_GET(self):
        if self.path in {"/","/healthz"}:
            return self.reply(200,{"healthy":True})
        if self.path!="/probe":
            return self.reply(404,{"error":"not_found"})
        if len(TOKEN)<32 or not hmac.compare_digest(self.headers.get("Authorization",""),"Bearer "+TOKEN):
            return self.reply(401,{"error":"unauthorized"})
        return self.reply(200,STATUS.copy())

def work():
    start=time.monotonic()
    stage="inputs"
    try:
        if len(TOKEN)<32 or not MODEL.is_file():raise RuntimeError("configuration")
        STATUS.update(state="running",stage=stage)
        with tempfile.TemporaryDirectory(prefix="radin-private-canary-") as tmp:
            d=Path(tmp)
            bounded(["ffmpeg","-v","error","-nostdin","-y","-threads","1","-f","lavfi","-i",
                     "color=c=black:s=360x640:r=24:d=37","-f","lavfi","-i",
                     "sine=frequency=330:sample_rate=44100:duration=37","-f","lavfi","-i",
                     "flite=text='The test narrator is combined with a low background tone.':voice=slt",
                     "-filter_complex","[1:a]volume=0.18[bg];[2:a]apad=whole_dur=37[orig];[bg][orig]amix=inputs=2:normalize=0[m]",
                     "-map","0:v:0","-map","[m]","-t","37","-ar","44100","-ac","2",
                     "-c:v","libx264","-preset","ultrafast","-threads","1","-c:a","aac","video.mp4"],d,CAP_MIB,240)
            bounded(["ffmpeg","-v","error","-nostdin","-y","-f","lavfi","-i",
                     "flite=text='Private studio canary.':voice=slt","-c:a","libmp3lame","voice.mp3"],
                    d,CAP_MIB,120)
            (d/"meta.json").write_text(json.dumps({"topic":"general","groups":[[["آزمایش",200,580],["استودیویی",600,980]]]}),encoding="utf-8")
            stage="studio";STATUS.update(stage=stage)
            canary(d,MODEL,CAP_MIB)
            result=probe(d,"output.mp4","mov")
            streams=result["streams"]
            picture=next(x for x in streams if x["codec_type"]=="video")
            seconds=float(result["format"]["duration"])
            if abs(seconds-TEST_SECONDS)>.045 or picture["width"]!=360 or picture["height"]!=640 or len(streams)!=2:
                raise RuntimeError("output_contract")
            STATUS.update(state="complete",stage="done",seconds=seconds,width=360,height=640,elapsed=round(time.monotonic()-start,1),kernel_peak_mib=usage_from_container())
            print("original_bed_canary_complete",flush=True)
    except Exception as e:
        error=str(e) if str(e) in {"canary_memory_budget","canary_timeout","canary_stage_failed","output_contract","configuration"} else "canary_failed"
        STATUS.update(state="failed",stage=stage,error=error,elapsed=round(time.monotonic()-start,1),kernel_peak_mib=usage_from_container())
        print("original_bed_canary_failed "+stage+" "+error,flush=True)

if __name__=="__main__":
    server=ThreadingHTTPServer(("0.0.0.0",int(os.environ.get("PORT","10000"))),Handler)
    threading.Thread(target=work,daemon=True).start()
    server.serve_forever()
