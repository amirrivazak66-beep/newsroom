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
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import subtitle_pilot
import studio_words
import studio_async
import studio_subtitle_preview
import logo_gate

MIB = 1024 * 1024
LIMITS = {"video.mp4": 39*MIB, "voice.wav": 9*MIB, "anchors.json": 16384}
PACKET_LIMIT = sum(LIMITS.values()) + 4096
RENDER = Path(__file__).with_name("render_dub.py")
SLOT = threading.BoundedSemaphore(1)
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


# Economic covers: original-video frames only, no AI, no audio or URL fetching.
# Share the pre-existing single rendering slot so this endpoint never queues
# extra media work or runs in parallel with a dubbing/subtitle task.
ECON_FRAME_LIMIT = 20 * MIB
ECON_FRAME_JPEG_LIMIT = 2 * MIB
ECON_FRAME_WINDOW = 8.0
ECON_FRAME_FF = ["-v", "error", "-max_alloc", "67108864", "-protocol_whitelist", "file",
                 "-enable_drefs", "0", "-use_absolute_path", "0", "-f", "mov"]

def cover_frame_score(gray):
    if len(gray) != 128 * 128:
        raise ValueError("invalid score frame")
    # Mean clipped second-order contrast, weakly favor central detail over subtitles,
    # noisy edge regions or title cards; this is a purely classical image heuristic.
    total = weight = 0.0
    for y in range(2, 126):
        for x in range(2, 126):
            i = y * 128 + x
            c = gray[i]
            lap = abs(4*c - gray[i-1] - gray[i+1] - gray[i-128] - gray[i+128])
            w = 1.0 if 23 <= x <= 104 and 14 <= y <= 102 else 0.35
            total += min(70, lap) * w
            weight += w
    avg = sum(gray)/len(gray)
    # Avoid a fully black/white fade but preserve genuine dark news footage.
    return total/weight * min(1.0, max(0.15, min(avg,255-avg) / 30.0))


def jpeg_dimensions(data):
    if data[:2]!=b"\xff\xd8":
        raise ValueError("invalid cover jpeg")
    at=2
    while at+4<=len(data):
        if data[at]!=255:
            raise ValueError("invalid marker")
        while at<len(data) and data[at]==255:
            at+=1
        if at>=len(data): break
        marker=data[at];at+=1
        if marker in (0xDA,0xD9): break
        if at+2>len(data): break
        n=int.from_bytes(data[at:at+2],"big")
        if n<2 or at+n>len(data): break
        if marker in (0xC0,0xC1,0xC2):
            if n<7: break
            return int.from_bytes(data[at+5:at+7],"big"),int.from_bytes(data[at+3:at+5],"big")
        at+=n
    raise ValueError("cover jpeg dimensions missing")


def cover_crop(jpeg,w,h):
    # Return original pixels plus an optional conservative crop. Never choose a
    # crop for an undersized frame, an ambiguous crowded scene or if it clips
    # a distinct large feature. Classical Canny contours; no ML or recognition.
    if w<333 or h<180:
        return "framed",None
    target_h=min(h,round(w*788/1080))
    if target_h==h:
        return "fullwidth",(0,0,w,h)
    import cv2
    import numpy as np
    # OpenCV and NumPy are already pinned dependencies of the existing worker.
    cv2.setNumThreads(1)
    g=cv2.imdecode(np.frombuffer(jpeg,dtype=np.uint8),cv2.IMREAD_GRAYSCALE)
    if g is None or g.shape!=(h,w):
        return "framed",None
    ratio=min(320/w,720/h)
    aw,ah=round(w*ratio),round(h*ratio)
    g=cv2.resize(g,(aw,ah),interpolation=cv2.INTER_AREA)
    e=cv2.Canny(cv2.GaussianBlur(g,(5,5),0),40,120)
    e=cv2.morphologyEx(e,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8),iterations=2)
    contours,_=cv2.findContours(e,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    if len(contours)>3000:
        return "framed",None
    rows=[(cv2.contourArea(c),*cv2.boundingRect(c)) for c in contours]
    band=min(ah,round(target_h*ratio))
    # A sufficiently large, largely enclosed foreground region, with margins
    # above/below, is stronger evidence than raw fine-edge density (which may
    # be dominated by a dashboard, ticker, or frame boundary).
    plausible=[r for r in rows if r[0]>=aw*ah*.008 and r[1]>2 and r[2]>2 and
               r[1]+r[3]<aw-2 and r[2]+r[4]<ah-2 and
               aw*.16<=r[3]<=aw*.8 and ah*.10<=r[4]<=band*.80 and
               r[3]/r[4]<3 and r[4]/r[3]<3 and
               abs(r[1]+r[3]/2-aw/2)<aw*.32]
    if not plausible:
        return "framed",None
    area,x,y,rw,rh=max(plausible)
    top=max(0,min(ah-band,round(y+rh/2-band/2)))
    # Any other distinct compact region or broad, dense band excluded from the
    # crop may carry visual evidence or a source label. Do not isolate a crop.
    for a,xx,yy,ww,hh in rows:
        if yy>=top and yy+hh<=top+band:
            continue
        compact=(xx>2 and xx+ww<aw-2 and a>=max(aw*ah*.0025,area*.30)
                 and ww>=aw*.065 and hh>=ah*.035)
        dense_wide=ww>=aw*.70 and hh>=ah*.025 and a>=aw*ah*.012
        if compact or dense_wide:
            return "framed",None
    yy=max(0,min(h-target_h,round(top/ratio)))
    return "fullwidth",(0,yy,w,target_h)

def extract_economic_frame(work, seconds_budget=15):
    import math
    deadline=time.monotonic()+seconds_budget
    source=work/"source.mp4"
    with source.open("rb") as f:
        header=f.read(16)
    if len(header)<12 or header[4:8]!=b"ftyp":
        raise ValueError("economic cover source format")
    # Probe bounded H.264 video only. Prevent external track references, playlists,
    # oversized frames and exotic decoders from sharing the free worker.
    info=subprocess.run(["ffprobe",*ECON_FRAME_FF,"-probesize","2000000",
        "-analyzeduration","2000000","-select_streams","v",
        "-show_entries","stream=codec_name,width,height,sample_aspect_ratio,avg_frame_rate,coded_width,coded_height:format=duration",
        "-of","json","source.mp4"],cwd=work,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
        timeout=min(3,max(.1,deadline-time.monotonic())),check=True)
    metadata=json.loads(info.stdout)
    streams=metadata.get("streams",[])
    if len(streams)!=1:
        raise ValueError("economic cover video stream count")
    stream=streams[0]; w=int(stream.get("width",0)); h=int(stream.get("height",0))
    cw=int(stream.get("coded_width",0)) or w; ch=int(stream.get("coded_height",0)) or h
    if stream.get("codec_name")!="h264" or not(16<=w<=1920 and 16<=h<=1920 and
            16<=cw<=1920 and 16<=ch<=1920 and cw*ch<=2304000 and w*h<=2304000):
        raise ValueError("economic cover decoder limit")
    if stream.get("sample_aspect_ratio") not in (None,"1:1","0:1","N/A"):
        raise ValueError("economic cover non-square pixels")
    rate_num,rate_den=map(int,str(stream["avg_frame_rate"]).split("/"))
    if rate_den<=0 or not 1<=rate_num/rate_den<=60:
        raise ValueError("economic cover frame rate")
    duration=float(metadata["format"]["duration"])
    if not math.isfinite(duration) or not .1<=duration<=600:
        raise ValueError("economic cover duration")
    # Select only from the first short segment. A sampled image is a real decoded
    # frame, no content synthesis or compositing, and contains its original marks.
    end=max(.05,min(ECON_FRAME_WINDOW,duration-.08))
    stamps=sorted({round(end*f,3) for f in (0.04,.15,.30,.48,.68,.90)})
    candidates=[]
    for idx,stamp in enumerate(stamps):
        remaining=deadline-time.monotonic()
        if remaining<.4:
            break
        jpg=work/("f%d.jpg"%idx)
        score_path=work/("f%d.gray"%idx)
        cmd=["ffmpeg",*ECON_FRAME_FF,"-nostdin","-y","-threads","1","-max_pixels","2304000",
             "-ss",str(stamp),"-i","source.mp4","-an","-sn","-dn","-filter_complex_threads","1",
             "-filter_complex","[0:v:0]split=2[a][b];[a]deblock=filter=weak:block=8:alpha=0.07:beta=0.05:gamma=0.03:delta=0.03:planes=1,unsharp=5:5:0.35:5:5:0[aout];[b]scale=128:128,format=gray[bout]",
             "-map","[aout]","-frames:v","1","-c:v","mjpeg","-threads","1","-q:v","3","-f","image2",str(jpg.name),
             "-map","[bout]","-frames:v","1","-c:v","rawvideo","-threads","1","-f","rawvideo",str(score_path.name)]
        try:
            subprocess.run(cmd,cwd=work,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True,
                           timeout=min(2.5,remaining))
            if not (32<jpg.stat().st_size<=ECON_FRAME_JPEG_LIMIT and score_path.stat().st_size==16384):
                continue
            score=cover_frame_score(score_path.read_bytes())
            raw=jpg.read_bytes()
            jw,jh=jpeg_dimensions(raw)
            if (jw,jh) not in ((w,h),(h,w)):
                continue
            try:
                mode,crop=cover_crop(raw,jw,jh)
            except Exception:
                # A non-essential composition heuristic cannot make a genuine
                # decodable original unavailable; keep the entire image.
                mode,crop="framed",None
            candidates.append((score,jpg,stamp,jw,jh,mode,crop))
        except (subprocess.TimeoutExpired,subprocess.CalledProcessError,OSError,ValueError):
            continue
    if not candidates:
        raise ValueError("economic cover decode failed")
    best=max(candidates,key=lambda c:c[0])
    # Prefer a safely composable original only when it is similarly sharp.
    suitable=[c for c in candidates if c[5]=="fullwidth" and c[0]>=best[0]*.75]
    if suitable:
        best=max(suitable,key=lambda c:c[0])
    return best[1:]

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


    def economic_cover_frame(self):
        try:
            lengths=self.headers.get_all("Content-Length",[])
            length=int(lengths[0]) if len(lengths)==1 else 0
        except ValueError:
            length=0
        if not (0<length<=ECON_FRAME_LIMIT) or self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type")!="application/octet-stream":
            self.reply(400,b'{"error":"invalid_cover_video"}')
            return
        if not SLOT.acquire(blocking=False):
            self.reply(503,b'{"error":"busy"}')
            return
        try:
            with tempfile.TemporaryDirectory(prefix="radin-economic-cover-") as directory:
                deadline=time.monotonic()+12
                work=Path(directory)
                self.connection.settimeout(4)
                with (work/"source.mp4").open("wb") as target:
                    while length:
                        if time.monotonic()>deadline:
                            raise TimeoutError("upload timeout")
                        data=self.rfile.read1(min(length,65536))
                        if not data:
                            raise ValueError("truncated")
                        target.write(data)
                        length-=len(data)
                self.connection.settimeout(20)
                output,stamp,native_w,native_h,mode,crop=extract_economic_frame(work)
                self.send_response(200)
                self.send_header("Content-Type","image/jpeg")
                self.send_header("Content-Length",str(output.stat().st_size))
                self.send_header("Cache-Control","private, no-store")
                self.send_header("X-Radin-Frame-Time",str(stamp))
                self.send_header("X-Radin-Frame-Native-Width",str(native_w))
                self.send_header("X-Radin-Frame-Native-Height",str(native_h))
                self.send_header("X-Radin-Frame-Mode",mode)
                if crop is not None:
                    self.send_header("X-Radin-Frame-Crop",",".join(map(str,crop)))
                self.end_headers()
                with output.open("rb") as f:
                    shutil.copyfileobj(f,self.wfile,65536)
        except (BrokenPipeError,ConnectionResetError):
            pass
        except (subprocess.TimeoutExpired,TimeoutError):
            try:
                self.reply(504,b'{"error":"cover_frame_timeout"}')
            except OSError:
                pass
        except (ValueError,TypeError,KeyError,OSError,subprocess.CalledProcessError):
            try:
                self.reply(422,b'{"error":"cover_frame_rejected"}')
            except OSError:
                pass
        finally:
            SLOT.release()

    def economic_promo_clean(self):
        try:
            lengths=self.headers.get_all("Content-Length",[])
            length=int(lengths[0]) if len(lengths)==1 else 0
        except ValueError:
            length=0
        if not (30<=length<=8*MIB) or self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type")!="application/octet-stream":
            self.reply(400,b'{"error":"invalid_promo_image"}')
            return
        if not SLOT.acquire(blocking=False):
            self.reply(503,b'{"error":"busy"}')
            return
        try:
            self.connection.settimeout(4)
            deadline=time.monotonic()+12
            raw=bytearray()
            while length:
                if time.monotonic()>deadline:raise TimeoutError("upload timeout")
                data=self.rfile.read1(min(length,65536))
                if not data:raise ValueError("truncated")
                raw.extend(data);length-=len(data)
            # Isolated short-lived process releases OCR/image memory after each request.
            with tempfile.TemporaryDirectory(prefix="radin-promo-") as directory:
                paths=[Path(directory)/name for name in ("source.bin","result.bin","meta.json")]
                paths[0].write_bytes(raw)
                author=self.headers.get("X-Radin-Promo-Author","")
                if author and not re.fullmatch(r"[A-Za-z0-9_.]{3,30}",author):raise ValueError("invalid author")
                subprocess.run([sys.executable,str(Path(__file__).with_name("promo_clean.py")),*map(str,paths)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=34,check=True,env={**os.environ,"OMP_THREAD_LIMIT":"1","OPENBLAS_NUM_THREADS":"1","RADIN_PROMO_SOURCE_AUTHOR":author,"RADIN_CATEGORY_NEEDED":"1" if self.headers.get("X-Radin-Category-Needed")=="1" else "0"})
                if not 30<=paths[1].stat().st_size<=8*MIB or paths[2].stat().st_size>1000:raise ValueError("invalid output")
                result=paths[1].read_bytes();meta=json.loads(paths[2].read_text())
            self.connection.settimeout(10)
            self.send_response(200)
            self.send_header("Content-Type",{"JPEG":"image/jpeg","PNG":"image/png","WEBP":"image/webp"}[meta["format"]])
            self.send_header("Content-Length",str(len(result)))
            self.send_header("Cache-Control","private, no-store")
            self.send_header("X-Radin-Promo-Version","v1")
            self.send_header("X-Radin-Promo-Removed",str(meta["removed"]))
            self.send_header("X-Radin-Promo-Review",str(meta["review"]))
            self.send_header("X-Radin-Promo-Source-SHA256",meta["source_sha"])
            if meta.get("category_hint") in {"medical","lifestyle","economic","political","social","technology","international","culture","sports"}:self.send_header("X-Radin-Category-Hint",meta["category_hint"])
            self.end_headers();self.wfile.write(result)
        except (BrokenPipeError,ConnectionResetError):
            pass
        except (subprocess.TimeoutExpired,TimeoutError):
            try:self.reply(504,b'{"error":"promo_scan_timeout"}')
            except OSError:pass
        except Exception:
            # Never log OCR text or user media.
            try:self.reply(422,b'{"error":"promo_scan_rejected"}')
            except OSError:pass
        finally:
            SLOT.release()

    def do_POST(self):
        if self.path not in {"/v1/render", "/v1/subtitles", "/v1/studio-preview", "/v1/studio-words", "/v1/studio-subtitles", "/v1/studio-async", "/v1/logo-check", "/v1/economic-cover-frame", "/v1/economic-promo-clean"}:
            self.reply(404, b'{"error":"not_found"}')
            return
        expected = "Bearer " + self.server.render_token
        provided = self.headers.get("Authorization", "")
        if not hmac.compare_digest(provided.encode("latin-1"), expected.encode("ascii")):
            self.reply(401, b'{"error":"unauthorized"}')
            return
        if self.path == "/v1/economic-promo-clean":
            self.economic_promo_clean()
            return
        if self.path == "/v1/economic-cover-frame":
            self.economic_cover_frame()
            return
        if self.path == "/v1/logo-check":
            self.scan_logo()
            return
        if self.path == "/v1/studio-async":
            self.render_studio_async()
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

