"""Bounded local MP4 split/concat tools for a staged long-video worker."""
import math
import subprocess
from pathlib import Path


def cut(source: Path, target: Path, start_ms: int, end_ms: int):
    if (type(start_ms) is not int or type(end_ms) is not int
            or not 0 <= start_ms < end_ms <= start_ms + 45000
            or source.suffix.lower() != ".mp4" or target.suffix != ".mp4"
            or source.resolve() == target.resolve()):
        raise ValueError("invalid studio cut")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-nostdin", "-n", "-ss", f"{start_ms/1000:.3f}",
         "-f", "mov", "-protocol_whitelist", "file", "-threads", "1", "-i", str(source),
         "-t", f"{(end_ms-start_ms)/1000:.3f}", "-map", "0:v:0", "-an",
         "-c:v", "libx264", "-threads", "1", "-preset", "ultrafast", "-crf", "15",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(target)],
        check=True, timeout=100, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    if not target.is_file() or target.stat().st_size < 32:
        raise ValueError("studio cut failed")


def join(directory: Path, count: int, expected_ms: int):
    # The caller puts receipts in ordered server-owned names. Never interpret filenames from a user.
    if type(count) is not int or not 1 <= count <= 400 or type(expected_ms) is not int or expected_ms < 1:
        raise ValueError("invalid part count")
    inputs = [f"rendered-{i:04d}.mp4" for i in range(count)]
    if not all((directory/x).is_file() and not (directory/x).is_symlink() for x in inputs):
        raise ValueError("missing studio part")
    manifest = directory/"ordered-parts.ffconcat"
    with manifest.open("x", encoding="ascii") as f:
        f.write("ffconcat version 1.0\n")
        for path in inputs:
            f.write(f"file {path}\n")
    output = directory/"joined.mp4"
    try:
        subprocess.run(["ffmpeg","-v","error","-nostdin","-n","-f","concat","-safe","1",
                        "-protocol_whitelist","file","-i",manifest.name,"-map","0:v:0","-map","0:a:0?",
                        "-c","copy","-movflags","+faststart",output.name],cwd=directory,check=True,
                       timeout=120,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        p=subprocess.run(["ffprobe","-v","error","-f","mov","-protocol_whitelist","file","-show_entries",
                          "format=duration","-of","csv=p=0",output.name],cwd=directory,check=True,
                         timeout=15,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        duration=float(p.stdout)
        if not math.isfinite(duration) or abs(duration*1000-expected_ms)>max(180,65*count):
            raise ValueError("studio join duration")
    finally:
        manifest.unlink(missing_ok=True)
    return output
