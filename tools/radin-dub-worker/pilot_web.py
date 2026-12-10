Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed.
"""Authenticated, bounded smoke-test endpoint. Never invokes paid APIs."""
import hmac
import json
import time
import re
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import hashlib
import math
import secrets
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import subtitle_pilot
import studio_words
import studio_async
import studio_bed_job
import studio_subtitle_preview
import logo_gate

MIB = 1024 * 1024
LIMITS = {"video.mp4": 39*MIB, "voice.wav": 9*MIB, "anchors.json": 16384}
PACKET_LIMIT = sum(LIMITS.values()) + 4096
RENDER = Path(__file__).with_name("render_dub.py")
SLOT = threading.BoundedSemaphore(1)
STUDIO_TEST_JOBS = {}
STUDIO_TEST_REQUESTS = {}
STUDIO_TEST_LOCK = threading.Lock()
TOPICS = {"general", "science", "economy", "culture", "sports"}


# Isolated vertical studio pilot. Only fixed filenames, structured timing and
# the approved ASS subset are accepted. FFmpeg never receives a user command.
STUDIO = {"video.mp4": 20*MIB, "voice.mp3": 3*MIB, "bed.wav": 10*MIB,
          "captions.ass": 64*1024}
STUDIO_HEAD = """[Script Info]
ScriptType: v4.00+
PlayResX: 720
PlayResY: 1280
ScaledBorderAndShadow: yes
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Studio,Noto Sans Arabic,140,&H00FFFFFF,&H0000CFFF,&H00000000,&H4A000000,-1,0,0,0,100,100,0,0,1,9,10,2,36,36,165,-1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
TS = r"0:00:([0-5][0-9])\.([0-9]{2})"
TEXT_TAG = re.compile(r"^\{\\an2\\pos\(360,1167\)\\xshad0\\yshad10\\blur0\.45(?:\\fad\((?:55,0|55,50|0,50)\))?\}")
RULE = r"{\an7\pos(269,1187)\bord0\shad0\blur0.35\1c&H0038CFFF&\p1}m 4 0 l 178 0 b 183 0 183 8 178 8 l 4 8 b -1 8 -1 0 4 0"
SRC = (0, 6, 11.75, 14.45, 20.25, 27, 32, 36, 41.566667)
DST = (0, 11.38, 15.16, 19.36, 24.52, 34.48, 36.86, 41.16, 48.65)

def check_studio_ass(raw):
    if not raw.startswith(STUDIO_HEAD):
        raise ValueError("unexpected studio style")
    rows = raw[len(STUDIO_HEAD):].splitlines()
    if not 2 <= len(rows) <= 236:
        raise ValueError("studio event count")
    prior = [0, 0]
    for row in rows:
        hit = re.fullmatch(r"Dialogue: ([01]),"+TS+","+TS+r",Studio,,0,0,0,,(.{1,650})", row)
        if not hit:
            raise ValueError("studio event")
        layer, sec1, ms1, sec2, ms2, body = hit.groups()
        start, stop = int(sec1)*100+int(ms1), int(sec2)*100+int(ms2)
        idx = int(layer)
        if not prior[idx] <= start < stop <= 4865:
            raise ValueError("studio timing")
        prior[idx] = stop
        if idx:
            if body != RULE:
                raise ValueError("unexpected drawing")
        else:
            body, n = TEXT_TAG.subn("", body, count=1)
            for tag in (r"{\1c&H0038CFFF&}", r"{\1c&H00FFFFFF&}"):
                body = body.replace(tag, "")
            if n != 1 or not 1 <= len(body.split(r"\N")) <= 2:
                raise ValueError("studio text lines")
            for line in body.split(r"\N"):
                if not re.fullmatch(r"[\u202b][^{}\\<>\x00-\x1f\u202a-\u202e]{1,140}[\u202c]", line):
                    raise ValueError("studio text")
    if min(prior) < 4700:
        raise ValueError("incomplete studio")

def studio_render(work):
    check_studio_ass((work/"captions.ass").read_text(encoding="utf-8"))
    import json
    def probe(name, entries):
        data = subprocess.run(
            ["ffprobe","-v","error","-protocol_whitelist","file","-show_entries",entries,
             "-of","json",name], cwd=work, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, check=True, timeout=6)
        return json.loads(data.stdout)
    info = probe("video.mp4","stream=codec_type,width,height:format=duration")
    vid = [x for x in info["streams"] if x.get("codec_type")=="video"]
    if len(vid)!=1 or (vid[0].get("width"),vid[0].get("height"))!=(720,1280) or not 41.5<=float(info["format"]["duration"])<=41.8:
        raise ValueError("unexpected vertical source")
    for name in ("voice.mp3","bed.wav"):
        if not 48<=float(probe(name,"format=duration")["format"]["duration"])<=50:
            raise ValueError("unexpected audio duration")
    expr = str(DST[-1])
    for i in reversed(range(len(SRC)-1)):
        a,b=SRC[i:i+2]
        c,d=DST[i:i+2]
        expr=f"if(lt(T,{b:.6f}),{c:.6f}+(T-{a:.6f})*{(d-c)/(b-a):.8f},{expr})"
    graph = (
        f"[0:v]settb=AVTB,setpts='{expr}/TB',fps=30,tpad=stop_mode=clone:stop_duration=0.15,"
        "trim=duration=48.65,ass=captions.ass[v];"
        "[1:a]aresample=48000,volume=4dB,alimiter=limit=0.88:latency=true,"
        "apad=whole_dur=48.65,asplit=2[voice][side];"
        "[2:a]aresample=48000,volume=0.34[bed];"
        "[bed][side]sidechaincompress=threshold=0.035:ratio=4:attack=23:release=310[ducked];"
        "[voice][ducked]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89:latency=true[a]"
    )
    subprocess.run(
        ["ffmpeg","-v","error","-nostdin","-y","-threads","2","-protocol_whitelist","file",
         "-f","mov","-i","video.mp4","-protocol_whitelist","file","-f","mp3","-i","voice.mp3",
         "-protocol_whitelist","file","-f","wav","-i","bed.wav","-filter_complex_threads","1",
         "-filter_complex",graph,"-map","[v]","-map","[a]","-c:v","libx264","-threads","1",
         "-preset","ultrafast","-crf","18","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k",
         "-movflags","+faststart","-t","48.65","output.mp4"],cwd=work,check=True,
        stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=105)
    meta=probe("output.mp4","stream=codec_type,codec_name,width,height:format=duration")
    if {s.get("codec_name") for s in meta["streams"]}!={"h264","aac"} or not 48.6<=float(meta["format"]["duration"])<=48.75:
        raise ValueError("studio output contract")
    return work/"output.mp4"


def unpack(bundle, directory, limits=LIMITS, required=None):
    required = required or {"video.mp4", "voice.wav"}
    with zipfile.ZipFile(bundle) as archive:
        members = archive.infolist()
        names = {m.filename for m in members}
        if not required <= names <= limits.keys() or len(members) != len(names):
            raise ValueError("invalid input names")
        for member in members:
            if member.compress_type != zipfile.ZIP_STORED or not 0 < member.file_size <= limits[member.filename]:
                raise ValueError("invalid input size/type")
            with archive.open(member) as source, (directory/member.filename).open("wb") as target:
                shutil.copyfileobj(source, target, 64*1024)

class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(20)

    def log_message(self, *_):
        pass

    def reply(self, status, payload):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == "/healthz":
            self.reply(200, b'{"ok":true,"mode":"private-pilot"}')
        elif self.path.startswith("/v1/studio-test-render/") and os.environ.get("RADIN_STUDIO_BED_ONLY") == "1":
            expected = "Bearer " + self.server.render_token
            provided = self.headers.get("Authorization", "")
            if not hmac.compare_digest(provided.encode("latin-1"), expected.encode("ascii")):
                self.reply(401, b'{"error":"unauthorized"}')
                return
            test_id = self.path.removeprefix("/v1/studio-test-render/")
            if not re.fullmatch(r"[0-9a-f]{32}", test_id):
                self.reply(404, b'{"error":"not_found"}')
                return
            with STUDIO_TEST_LOCK:
                job = STUDIO_TEST_JOBS.get(test_id)
                response = dict(job) if job else None
            if response is None:
                self.reply(404, b'{"error":"not_found"}')
            else:
                self.reply(200, json.dumps(response, separators=(",", ":")).encode("ascii"))
        else:
            self.reply(404, b'{"error":"not_found"}')

    def render_subtitles(self, engine=subtitle_pilot):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if not (0 < length <= engine.MAX_PACKET) or self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type") != "application/octet-stream":
            self.reply(400, b'{"error":"invalid_request"}')
            return
        if not SLOT.acquire(blocking=False):
            self.reply(503, b'{"error":"busy"}')
            return
        try:
            with tempfile.TemporaryDirectory(prefix="radin-subtitle-") as path:
                work = Path(path)
                try:
                    end = engine.receive(self.rfile, length, work)
                    output = engine.render(work, end)
                except subprocess.TimeoutExpired:
                    self.reply(504, b'{"error":"render_timeout"}')
                    return
                except (ValueError, KeyError, OSError, subprocess.CalledProcessError):
                    self.reply(422, b'{"error":"render_rejected"}')
                    return
                self.send_response(200)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Length", str(output.stat().st_size))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                with output.open("rb") as f:
                    shutil.copyfileobj(f, self.wfile, 64*1024)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            pass
        finally:
            SLOT.release()

    def render_studio_async(self):
        import json
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<=studio_async.MAX_JSON or self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type")!="application/json":
                raise ValueError("length")
            data=studio_async.validate(json.loads(studio_words.read_exact(self.rfile,n)))
            if os.environ.get("RADIN_STUDIO_BED_ONLY") == "1" and len(data) != 5:
                raise ValueError("isolated worker requires saved original bed")
        except (ValueError,TypeError,KeyError,UnicodeError):
            self.reply(400,b'{"error":"invalid_request"}')
            return
        if not SLOT.acquire(blocking=False):
            self.reply(503,b'{"error":"busy"}')
            return
        def perform():
            try:
                studio_async.run(data)
                print("studio async render committed",flush=True)
            except studio_async.RenderStageError as exc:
                print(f"studio async render {exc}",flush=True)
            except Exception:
                print("studio async render unexpected_failed",flush=True)
            finally: SLOT.release()
        try:
            threading.Thread(target=perform,daemon=True).start()
        except RuntimeError:
            SLOT.release()
            self.reply(503,b'{"error":"worker_unavailable"}')
            return
        self.reply(202,b'{"queued":true}')

    def render_studio_test(self):
        import base64, io, json, subprocess, tempfile, wave
        from array import array
        from pathlib import Path
        import studio_bed_canary
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<=2*1024*1024 or self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type")!="application/json":
                raise ValueError("request")
            data=json.loads(studio_words.read_exact(self.rfile,n))
            if not isinstance(data,dict) or set(data)!={"key","original_bed","voice_wav","request_id"}:
                raise ValueError("fields")
            key=data["key"]
            if not isinstance(key,str) or not studio_async.KEY.fullmatch(key):
                raise ValueError("key")
            request_id=data["request_id"]
            if not isinstance(request_id,str) or not re.fullmatch(r"[0-9a-f]{32}",request_id):
                raise ValueError("request id")
            bed=studio_bed_job.mix_target(data["original_bed"],key)
            encoded=data["voice_wav"]
            if not isinstance(encoded,str) or len(encoded)>1500000:
                raise ValueError("voice size")
            raw=base64.b64decode(encoded,validate=True)
            if not 44<=len(raw)<=1024*1024 or raw[:4]!=b"RIFF" or raw[8:12]!=b"WAVE":
                raise ValueError("voice container")
            with wave.open(io.BytesIO(raw),"rb") as source:
                if source.getnchannels() not in {1,2} or source.getsampwidth()!=2 or not 8000<=source.getframerate()<=48000 or source.getnframes()>source.getframerate()*8:
                    raise ValueError("voice format")
        except (ValueError,TypeError,KeyError,UnicodeError,EOFError,base64.binascii.Error,wave.Error):
            self.reply(400,b'{"error":"invalid_request"}')
            return
        with STUDIO_TEST_LOCK:
            existing=STUDIO_TEST_REQUESTS.get(request_id)
            if existing:
                job=dict(STUDIO_TEST_JOBS[existing])
                self.reply(202,json.dumps({"job_id":existing,"state":job["state"]}).encode("ascii"))
                return
        if not SLOT.acquire(blocking=False):
            self.reply(503,b'{"error":"busy"}')
            return
        test_id=secrets.token_hex(16)
        with STUDIO_TEST_LOCK:
            STUDIO_TEST_REQUESTS[request_id]=test_id
            STUDIO_TEST_JOBS[test_id]={"state":"queued","stage":"queued"}

        def perform():
            stage_name="queued"
            def mark(stage,state="running",**extra):
                nonlocal stage_name
                stage_name=stage
                with STUDIO_TEST_LOCK:
                    STUDIO_TEST_JOBS[test_id]={"state":state,"stage":stage,**extra}
                print("studio_synthetic_test state="+state+" stage="+stage,flush=True)
            try:
                duration=36.04
                with tempfile.TemporaryDirectory(prefix="radin-studio-test-") as directory:
                    root=Path(directory)
                    mark("original_bed_read")
                    (root/"voice.wav").write_bytes(raw)
                    with (root/"original-bed.wav").open("wb") as target:
                        studio_async.read_into(bed,target,studio_bed_job.BED_CAP)
                    studio_bed_job._wav(root/"original-bed.wav",duration)
                    original_hash=hashlib.sha256((root/"original-bed.wav").read_bytes()).digest()
                    mark("synthetic_video")
                    studio_bed_canary.bounded(["ffmpeg","-v","error","-nostdin","-y","-threads","1","-f","lavfi","-i",
                        f"color=c=0x143469:s=720x1280:r=25:d={duration}","-an","-c:v","libx264","-threads","1",
                        "-preset","ultrafast","-pix_fmt","yuv420p","-t",str(duration),"video.mp4"],root,
                        studio_bed_canary.MEMORY_CAP_MIB,45)
                    mark("local_voice_encode")
                    studio_bed_canary.bounded(["ffmpeg","-v","error","-nostdin","-y","-threads","1","-i","voice.wav","-vn",
                        "-ac","1","-ar","44100","-c:a","libmp3lame","-b:a","64k","voice.mp3"],root,
                        studio_bed_canary.MEMORY_CAP_MIB,35)
                    meta={"topic":("general" if "general" in studio_words.TOPICS else sorted(studio_words.TOPICS)[0]),
                        "groups":[[["تست",0,600]]]}
                    (root/"meta.json").write_text(json.dumps(meta,ensure_ascii=False),encoding="utf-8")
                    mark("renderer_start")
                    output=studio_words.render(root,meta,encode_timeout=250,original_bed_file=root/"original-bed.wav",
                        progress=lambda name:mark("render_"+name))
                    if hashlib.sha256((root/"original-bed.wav").read_bytes()).digest()!=original_hash:
                        raise ValueError("bed changed")
                    mark("music_preservation_check")
                    studio_bed_canary.bounded(["ffmpeg","-v","error","-nostdin","-y","-threads","1","-ss","8","-t","20",
                        "-i","original-bed.wav","-ac","1","-ar","48000","-c:a","pcm_s16le","bed-tail.wav"],root,
                        studio_bed_canary.MEMORY_CAP_MIB,35)
                    studio_bed_canary.bounded(["ffmpeg","-v","error","-nostdin","-y","-threads","1","-ss","8","-t","20",
                        "-i","output.mp4","-vn","-ac","1","-ar","48000","-c:a","pcm_s16le","render-tail.wav"],root,
                        studio_bed_canary.MEMORY_CAP_MIB,35)
                    def pcm(path):
                        with wave.open(str(path),"rb") as f:
                            if f.getnchannels()!=1 or f.getsampwidth()!=2: raise ValueError("pcm format")
                            values=array("h"); values.frombytes(f.readframes(f.getnframes()))
                            return values
                    bed_samples=pcm(root/"bed-tail.wav"); out_samples=pcm(root/"render-tail.wav")
                    count=min(len(bed_samples),len(out_samples))
                    if count<480000: raise ValueError("music sample too short")
                    bed_mean=sum(bed_samples[:count])/count; out_mean=sum(out_samples[:count])/count
                    bed_var=sum((x-bed_mean)**2 for x in bed_samples[:count]); out_var=sum((x-out_mean)**2 for x in out_samples[:count])
                    covariance=sum((x-bed_mean)*(y-out_mean) for x,y in zip(bed_samples[:count],out_samples[:count]))
                    correlation=covariance/math.sqrt(bed_var*out_var) if bed_var>0 and out_var>0 else 0.0
                    rms_ratio=math.sqrt(out_var/bed_var) if bed_var>0 and out_var>0 else 0.0
                    if correlation<0.60 or not 0.12<rms_ratio<1.6:
                        raise ValueError("music preservation check")
                    report=studio_words.probe(root,"output.mp4","mov")
                    videos=[s for s in report["streams"] if s.get("codec_type")=="video"]
                    audios=[s for s in report["streams"] if s.get("codec_type")=="audio"]
                    actual=float(report["format"]["duration"])
                    if (len(videos)!=1 or videos[0].get("width")!=720 or videos[0].get("height")!=1280
                        or abs(actual-duration)>.045 or len(audios)!=1 or audios[0].get("codec_name")!="aac"
                        or not 0<output.stat().st_size<=39*studio_words.MIB
                        or not (root/"captions.ass").is_file() or "\u062a\u0633\u062a" not in (root/"captions.ass").read_text(encoding="utf-8")):
                        raise ValueError("render contract")
                    result={"ok":True,"width":720,"height":1280,"duration_seconds":round(actual,3),
                        "video_codec":videos[0].get("codec_name"),"audio_codec":audios[0].get("codec_name"),
                        "bytes":output.stat().st_size,"caption":"burned","local_voice":"mixed",
                        "saved_original_bed_unchanged":True,"music_tail_correlation":round(correlation,3),
                        "music_tail_rms_ratio":round(rms_ratio,3),"stored_or_sent":False}
                    mark("complete","complete",result=result)
            except subprocess.TimeoutExpired:
                code="render_timeout" if stage_name.startswith("render_") else "synthetic_tool_timeout"
                mark(stage_name,"failed",error=code)
            except studio_bed_canary.CanaryError as exc:
                code=str(exc) if str(exc) in {"canary_timeout","canary_memory_budget","canary_stage_failed"} else "synthetic_tool_failed"
                mark(stage_name,"failed",error=code)
            except Exception:
                code="music_preservation_check_failed" if stage_name=="music_preservation_check" else (
                    "render_failed" if stage_name.startswith("render_") or stage_name=="renderer_start" else "render_contract_failed")
                mark(stage_name,"failed",error=code)
            finally:
                SLOT.release()
        try:
            threading.Thread(target=perform,daemon=True).start()
        except RuntimeError:
            with STUDIO_TEST_LOCK:
                STUDIO_TEST_JOBS.pop(test_id,None)
                STUDIO_TEST_REQUESTS.pop(request_id,None)
            SLOT.release()
            self.reply(503,b'{"error":"worker_unavailable"}')
            return
        self.reply(202,json.dumps({"job_id":test_id,"state":"queued"}).encode("ascii"))

    def prepare_studio_bed(self):
        import json
        if studio_bed_job.settings() is None:
            self.reply(503,b'{"error":"original_bed_unavailable"}')
            return
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<=studio_async.MAX_JSON or self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type")!="application/json":
                raise ValueError("length")
            data=studio_bed_job.validate(json.loads(studio_words.read_exact(self.rfile,n)))
        except (ValueError,TypeError,KeyError,UnicodeError):
            self.reply(400,b'{"error":"invalid_request"}')
            return
        if not SLOT.acquire(blocking=False):
            self.reply(503,b'{"error":"busy"}')
            return
        def perform():
            try:
                studio_bed_job.run(data)
                print("studio original bed committed",flush=True)
            except studio_async.RenderStageError as exc:
                print(f"studio original bed {exc}",flush=True)
            except Exception:
                print("studio original bed failed",flush=True)
            finally: SLOT.release()
        try:
            threading.Thread(target=perform,daemon=True).start()
        except RuntimeError:
            SLOT.release()
            self.reply(503,b'{"error":"worker_unavailable"}')
            return
        self.reply(202,b'{"queued":true}')

    def scan_logo(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        kind = self.headers.get("X-Radin-Media-Kind")
        if not (0 < length <= logo_gate.MAX_BYTES) or kind not in {"photo", "video"} or self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type") != "application/octet-stream":
            self.reply(400,b'{"error":"invalid_scan_media"}')
            return
        if not SLOT.acquire(blocking=False):
            self.reply(503,b'{"error":"busy"}')
            return
        try:
            with tempfile.TemporaryDirectory(prefix="radin-logo-scan-") as directory:
                deadline=time.monotonic()+25
                path=Path(directory)/("photo" if kind=="photo" else "video")
                with path.open("wb") as target:
                    while length:
                        if time.monotonic()>deadline:
                            raise TimeoutError("media upload")
                        chunk=self.rfile.read1(min(length,65536))
                        if not chunk:
                            raise ValueError("truncated media")
                        target.write(chunk)
                        length-=len(chunk)
                result=logo_gate.scan(path,kind)
        except (TimeoutError, subprocess.TimeoutExpired):
            self.reply(422,b'{"decision":"review","reason":"scan_timeout"}')
        except ValueError as err:
            reason={
                "unscannable dimensions":"unsupported_dimensions",
                "duration outside scan limits":"duration_limit",
                "frame count outside scan limits":"duration_limit",
                "incomplete scan":"decode_failed",
                "truncated media":"download_failed",
            }.get(str(err),"decode_failed")
            self.reply(422,json.dumps({"decision":"review","reason":reason}).encode("ascii"))
        except Exception:
            self.reply(422,b'{"decision":"review","reason":"decode_failed"}')
        else:
            self.reply(200,json.dumps(result).encode("ascii"))
        finally:
            SLOT.release()

    def do_POST(self):
        if self.path == "/v1/studio-test-render" and os.environ.get("RADIN_STUDIO_BED_ONLY") != "1":
            self.reply(404, b'{"error":"not_found"}')
            return
        if os.environ.get("RADIN_STUDIO_BED_ONLY") == "1" and self.path not in {"/v1/studio-bed", "/v1/studio-async", "/v1/studio-test-render"}:
            self.reply(404, b'{"error":"not_found"}')
            return
        if self.path not in {"/v1/render", "/v1/subtitles", "/v1/studio-preview", "/v1/studio-words", "/v1/studio-subtitles", "/v1/studio-async", "/v1/logo-check", "/v1/studio-bed", "/v1/studio-test-render"}:
            self.reply(404, b'{"error":"not_found"}')
            return
        expected = "Bearer " + self.server.render_token
        provided = self.headers.get("Authorization", "")
        if not hmac.compare_digest(provided.encode("latin-1"), expected.encode("ascii")):
            self.reply(401, b'{"error":"unauthorized"}')
            return
        if self.path == "/v1/logo-check":
            self.scan_logo()
            return
        if self.path == "/v1/studio-bed":
            self.prepare_studio_bed()
            return
        if self.path == "/v1/studio-async":
            self.render_studio_async()
            return
        if self.path == "/v1/studio-test-render":
            self.render_studio_test()
            return
        engines = {"/v1/subtitles":subtitle_pilot,"/v1/studio-words":studio_words,"/v1/studio-subtitles":studio_subtitle_preview}
        if self.path in engines:
            self.render_subtitles(engines[self.path])
            return
        studio = self.path == "/v1/studio-preview"
        topic = self.headers.get("X-Radin-Topic", "general")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if (not 0 < length <= (sum(STUDIO.values())+4096 if studio else PACKET_LIMIT) or self.headers.get("Transfer-Encoding")
                or self.headers.get("Content-Type") != "application/zip" or topic not in TOPICS):
            self.reply(400, b'{"error":"invalid_request"}')
            return
        if not SLOT.acquire(blocking=False):
            self.reply(503, b'{"error":"busy"}')
            return
        try:
            with tempfile.TemporaryDirectory(prefix="radin-pilot-") as path:
                work = Path(path)
                bundle = work/"input.zip"
                try:
                    with bundle.open("wb") as f:
                        while length:
                            chunk = self.rfile.read(min(length, 64*1024))
                            if not chunk:
                                raise ValueError("truncated")
                            f.write(chunk)
                            length -= len(chunk)
                    unpack(bundle, work, STUDIO, STUDIO.keys()) if studio else unpack(bundle, work)
                except (ValueError, RuntimeError, EOFError, zipfile.BadZipFile, socket.timeout):
                    self.reply(400, b'{"error":"invalid_input"}')
                    return
                bundle.unlink()
                output = work/"output.mp4"
                if studio:
                    try:
                        result = studio_render(work)
                        if not 0 < result.stat().st_size <= 39*MIB:
                            raise ValueError("studio output size")
                    except subprocess.TimeoutExpired:
                        self.reply(504, b'{"error":"render_timeout"}')
                        return
                    except (ValueError, KeyError, OSError, subprocess.CalledProcessError):
                        self.reply(422, b'{"error":"studio_render_rejected"}')
                        return
                    self.send_response(200)
                    self.send_header("Content-Type", "video/mp4")
                    self.send_header("Content-Length", str(result.stat().st_size))
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    with result.open("rb") as f:
                        shutil.copyfileobj(f, self.wfile, 64*1024)
                    return
                cmd = [sys.executable, str(RENDER), "--video", str(work/"video.mp4"),
                       "--voice", str(work/"voice.wav"), "--output", str(output), "--topic", topic]
                if (work/"anchors.json").exists():
                    cmd += ["--anchors", str(work/"anchors.json")]
                try:
                    proc = subprocess.Popen(cmd, start_new_session=True, stdout=subprocess.DEVNULL,
                                            stderr=subprocess.DEVNULL, env={"PATH":os.environ["PATH"]})
                    try:
                        code = proc.wait(timeout=120)
                    except subprocess.TimeoutExpired:
                        import signal
                        os.killpg(proc.pid, signal.SIGKILL)
                        proc.wait()
                        self.reply(504, b'{"error":"render_timeout"}')
                        return
                except OSError:
                    self.reply(500, b'{"error":"render_unavailable"}')
                    return
                if code or not output.is_file() or not 0 < output.stat().st_size <= 49*MIB:
                    self.reply(422, b'{"error":"render_rejected"}')
                    return
                self.send_response(200)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Length", str(output.stat().st_size))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                with output.open("rb") as f:
                    shutil.copyfileobj(f, self.wfile, 64*1024)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            pass
        finally:
            SLOT.release()

def main():
    token = os.environ.get("RADIN_RENDER_TOKEN", "")
    if len(token) < 32 or not token.isascii():
        raise SystemExit("Set the private pilot token before starting")
    with ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "10000"))), Handler) as server:
        server.render_token = token
        server.serve_forever()

if __name__ == "__main__":
    main()

