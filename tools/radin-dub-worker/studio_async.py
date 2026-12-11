"""Authenticated render worker. Inputs and output are scoped storage capabilities."""
import base64
import http.client
import json
import re
import tempfile
import subprocess
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, unquote

import studio_words

HOST="gtbrkufbsllbosdyogfx.supabase.co"
ROOT="/storage/v1/object"
MAX_JSON=65536
ASYNC_ENCODE_TIMEOUT=250

class RenderStageError(RuntimeError):
    pass

@contextmanager
def stage(name):
    """Preserve actionable failure codes without leaking signed URLs or subprocess args."""
    try:
        yield
    except (TimeoutError, subprocess.TimeoutExpired):
        raise RenderStageError(name + "_timeout") from None
    except Exception:
        raise RenderStageError(name + "_failed") from None
KEY=re.compile(r"private-studio/([0-9]{5,15})/[a-f0-9-]{36}/[a-f0-9]{24}")

def signed_target(url, path_pattern):
    if not isinstance(url,str) or len(url)>2500: raise ValueError("signed url")
    p=urlsplit(url)
    q=parse_qs(p.query,strict_parsing=True)
    if p.scheme!="https" or p.netloc!=HOST or p.fragment or set(q)!={"token"} or len(q["token"])!=1:
        raise ValueError("signed origin")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{30,1800}",q["token"][0]) or not re.fullmatch(path_pattern,unquote(p.path)):
        raise ValueError("signed scope")
    return p.path+"?"+p.query

def validate(data):
    fields={"destination","video","voice_parts","key","meta"}
    if not isinstance(data,dict) or set(data) not in (fields, fields|{"original_bed"}):
        raise ValueError("job")
    key=data["key"]
    actor=KEY.fullmatch(key) if isinstance(key,str) else None
    if not actor: raise ValueError("job key")
    origin=re.escape(ROOT+"/sign/instagram-imports/")
    # Known bot-owned object paths; no traversal or redirects.
    video=signed_target(data["video"],origin+r"(?:ig|tg)/"+actor[1]+r"/(?:[A-Za-z0-9_-]+/){0,3}[A-Za-z0-9_-][A-Za-z0-9_.-]*\.mp4")
    dest=signed_target(data["destination"],re.escape(ROOT+"/upload/sign/instagram-imports/"+key+"/")+(r"(?:final-original-bed-v1|final-original-bed-v2)\.mp4" if "original_bed" in data else r"(?:final|final-brand-v1|final-brand-safe-v2)\.mp4"))
    if not isinstance(data["voice_parts"],list) or not 1<=len(data["voice_parts"])<=6: raise ValueError("voice parts")
    voice=[signed_target(url,re.escape(ROOT+"/sign/radin-private-voice-pilots/"+key+f"/voice-{index}.json"))
           for index,url in enumerate(data["voice_parts"])]
    studio_words.validate(data["meta"])
    if "original_bed" in data:
        from studio_bed_job import mix_target
        return video,dest,voice,data["meta"],mix_target(data["original_bed"],key)
    return video,dest,voice,data["meta"]

def read_into(target, dest, cap):
    conn=http.client.HTTPSConnection(HOST,timeout=18)
    try:
        conn.request("GET",target)
        res=conn.getresponse()
        if res.status!=200: raise OSError("storage download")
        total=0
        while chunk:=res.read(65536):
            total+=len(chunk)
            if total>cap: raise ValueError("download size")
            dest.write(chunk)
        if not total: raise ValueError("empty download")
    finally: conn.close()

def upload(target, file, content_type="video/mp4"):
    conn=http.client.HTTPSConnection(HOST,timeout=22)
    try:
        with file.open("rb") as media:
            conn.request("PUT",target,body=media,headers={"Content-Type":content_type,"Content-Length":str(file.stat().st_size)})
            res=conn.getresponse()
            # Storage can report a conflict if another run already committed this immutable artifact.
            if res.status not in {200,201,409}: raise OSError("storage upload")
            res.read(4096)
    finally: conn.close()

def run(validated, *, original_bed_models=None):
    import io
    video,dest,parts,meta=validated[:4]
    original=validated[4] if len(validated)==5 else None
    with tempfile.TemporaryDirectory(prefix="radin-studio-async-") as path:
        root=Path(path)
        with stage("source_read"):
            with (root/"video.mp4").open("wb") as target:
                read_into(video,target,studio_words.MAX_VIDEO)
            with (root/"video.mp4").open("rb") as f:
                if f.read(12)[4:8]!=b"ftyp": raise ValueError("container")
        with stage("voice_read"):
            encoded=[]
            for part in parts:
                buffer=io.BytesIO()
                read_into(part,buffer,610000)
                d=json.loads(buffer.getvalue())
                if not isinstance(d,dict) or set(d)!={"data"} or not isinstance(d["data"],str): raise ValueError("voice chunk")
                encoded.append(d["data"])
            voice=base64.b64decode("".join(encoded),validate=True)
            if not 1000<=len(voice)<=studio_words.MAX_VOICE: raise ValueError("voice bytes")
            (root/"voice.mp3").write_bytes(voice)
        prepared=None
        if original is not None:
            from studio_bed_job import BED_CAP, BED_NAME
            with stage("original_bed_read"):
                prepared=root/BED_NAME
                with prepared.open("wb") as target:
                    read_into(original,target,BED_CAP)
        with stage("media_render"):
            output=studio_words.render(root,meta,encode_timeout=ASYNC_ENCODE_TIMEOUT,original_bed_models=original_bed_models,original_bed_file=prepared)
        with stage("output_write"):
            upload(dest,output)
