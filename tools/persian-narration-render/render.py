"""Render a private narration preview from local, already approved assets."""
import argparse
import json
import math
import os
from pathlib import Path
import subprocess
import tempfile

LIMIT = 40 * 1024 * 1024
MAX_SECONDS = 180.0
MAX_SLOWDOWN = 1.5


def call(args):
    return subprocess.run(args, check=True, timeout=180, capture_output=True)


def inspect(path, kind):
    if not path.is_file() or not 0 < path.stat().st_size <= LIMIT:
        raise ValueError("invalid_asset_size")
    data = json.loads(call(["ffprobe", "-v", "error", "-protocol_whitelist", "file",
                            "-show_entries", "format=duration:stream=codec_type",
                            "-of", "json", str(path)]).stdout)
    seconds = float(data["format"]["duration"])
    if (not math.isfinite(seconds) or not 0 < seconds <= MAX_SECONDS + .15
            or not any(s["codec_type"] == kind for s in data["streams"])):
        raise ValueError("invalid_asset")
    return seconds, [s["codec_type"] for s in data["streams"]]


def plan(video, voice):
    if not 0 < video <= MAX_SECONDS or not 0 < voice <= MAX_SECONDS:
        raise ValueError("invalid_duration")
    duration = max(video, voice + .15)
    scale = duration / video
    if scale > MAX_SLOWDOWN or duration > MAX_SECONDS:
        raise ValueError("review_script_length")
    return duration, scale


def render(video, voice, output, music=None):
    if output.suffix.lower() != ".mp4" or output.exists():
        raise ValueError("invalid_output")
    seconds, scale = plan(inspect(video, "video")[0], inspect(voice, "audio")[0])
    args = ["ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file",
            "-i", str(video), "-protocol_whitelist", "file", "-i", str(voice)]
    # Only the picture is retimed. The original source audio is not mapped.
    picture = f"[0:v:0]setpts={scale:.8f}*(PTS-STARTPTS),fps=25,tpad=stop_mode=clone:stop_duration=0.15[v]"
    narration = "[1:a:0]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,apad"
    if music:
        inspect(music, "audio")
        args += ["-stream_loop", "-1", "-protocol_whitelist", "file", "-i", str(music)]
        sound = (narration + ",asplit=2[voice][side];"
                 "[2:a:0]aresample=48000,aformat=channel_layouts=stereo,volume=0.12[bed];"
                 "[bed][side]sidechaincompress=threshold=0.025:ratio=6:attack=20:release=280[duck];"
                 "[voice][duck]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.90[a]")
    else:
        sound = narration + "[a]"
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        target = Path(tmp) / "preview.mp4"
        call(args + ["-filter_complex", picture + ";" + sound, "-map", "[v]", "-map", "[a]",
                     "-t", f"{seconds:.4f}", "-map_metadata", "-1", "-map_chapters", "-1",
                     "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast",
                     "-c:a", "aac", "-b:a", "112k", "-movflags", "+faststart", str(target)])
        observed, tracks = inspect(target, "video")
        if sorted(tracks) != ["audio", "video"] or abs(observed - seconds) > .2:
            raise ValueError("invalid_render")
        os.link(target, output)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--video", type=Path, required=True)
    cli.add_argument("--voice", type=Path, required=True)
    cli.add_argument("--licensed-music", type=Path)
    cli.add_argument("--output", type=Path, required=True)
    opts = cli.parse_args()
    render(opts.video.resolve(), opts.voice.resolve(), opts.output.resolve(),
           opts.licensed_music.resolve() if opts.licensed_music else None)
