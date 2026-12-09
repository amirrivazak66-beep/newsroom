"""Private, limited MP4 subtitle proof. No provider calls."""
import json
import re
import struct
import subprocess
from pathlib import Path

MIB = 1024 * 1024
MAX_VIDEO = 20 * MIB
MAX_SRT = 32768
MAX_PACKET = MAX_VIDEO + MAX_SRT + 4
MAX_OUTPUT = 40 * MIB
STAMP = r"(\d{2}):(\d{2}):(\d{2}),(\d{3})"


def clean_srt(raw, preview=False):
    text = raw.decode("utf-8").replace("\r\n", "\n").strip()
    blocks = text.split("\n\n")
    if not 1 <= len(blocks) <= (160 if preview else 48):
        raise ValueError("cue count")
    result, previous = [], 0
    for i, block in enumerate(blocks, 1):
        lines = block.split("\n")
        if not 3 <= len(lines) <= 4 or lines[0] != str(i):
            raise ValueError("cue structure")
        match = re.fullmatch(STAMP + " --> " + STAMP, lines[1])
        if not match:
            raise ValueError("timestamp")
        values = list(map(int, match.groups()))
        def milliseconds(h, m, s, ms):
            if h or m > 59 or s > 59:
                raise ValueError("timestamp")
            return (60*m+s)*1000+ms
        start, end = milliseconds(*values[:4]), milliseconds(*values[4:])
        if not previous <= start < end <= (180500 if preview else 61000):
            raise ValueError("cue range")
        previous = end
        for line in lines[2:]:
            if not line.strip() or len(line) > 160 or re.search(r"[<>{}\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]", line):
                raise ValueError("subtitle text")
        result.append((block, end))
    return "\n\n".join(b for b, _ in result)+"\n", result[-1][1]


def receive(stream, length, directory, preview=False):
    head = stream.read(4)
    if len(head) != 4:
        raise ValueError("header")
    size, = struct.unpack(">I", head)
    left = length - 4 - size
    if not (0 < size <= MAX_SRT and 16 <= left <= MAX_VIDEO):
        raise ValueError("length")
    srt, end = clean_srt(stream.read(size),preview)
    with (directory/"input.mp4").open("wb") as target:
        first = stream.read(16)
        if len(first) != 16 or first[4:8] != b"ftyp":
            raise ValueError("video")
        target.write(first)
        left -= 16
        while left:
            chunk = stream.read(min(left, 65536))
            if not chunk:
                raise ValueError("truncated")
            target.write(chunk)
            left -= len(chunk)
    (directory/"captions.srt").write_text(srt, encoding="utf-8")
    return end


def render(directory, end):
    meta = subprocess.run(
        ["ffprobe", "-v", "error", "-f", "mov", "-protocol_whitelist", "file",
         "-show_entries", "stream=codec_type,width,height:format=duration",
         "-of", "json", "input.mp4"],
        cwd=directory, check=True, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, timeout=8)
    info = json.loads(meta.stdout)
    duration = float(info["format"]["duration"])
    videos = [s for s in info["streams"] if s["codec_type"] == "video"]
    if len(videos) != 1 or not 0 < duration <= 60 or end > duration*1000 + 500:
        raise ValueError("video duration")
    w, h = videos[0]["width"], videos[0]["height"]
    if not (2 <= w <= 1920 and 2 <= h <= 1920 and w*h <= 1920*1080 and w % 2 == h % 2 == 0):
        raise ValueError("video dimensions")
    subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", "-threads", "2",
         "-f", "mov", "-protocol_whitelist", "file", "-i", "input.mp4",
         "-filter_threads", "1", "-vf",
         "subtitles=captions.srt:force_style='FontName=DejaVu Sans,FontSize=20,BorderStyle=3,Outline=2,Shadow=0,Alignment=2,MarginV=28'",
         "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-threads", "2",
         "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "output.mp4"],
        cwd=directory, check=True, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, timeout=75)
    output = directory/"output.mp4"
    if not 0 < output.stat().st_size <= MAX_OUTPUT:
        raise ValueError("output size")
    return output
