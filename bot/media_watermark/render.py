"""Local FFmpeg watermark renderer; no API/AI call and no Telegram publication."""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import subprocess

LOGO = Path(__file__).parent / "assets" / "radin-watermark.png"


def probe(path: Path) -> dict:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-protocol_whitelist", "file,pipe", "-show_entries",
         "format=duration:stream=codec_type,width,height", "-of", "json", str(path)],
        capture_output=True, check=True, timeout=15,
    )
    return json.loads(result.stdout)


def placement(width: int, height: int, opacity: float = .75) -> dict:
    if not (16 <= width <= 4096 and 16 <= height <= 4096):
        raise ValueError("unsupported_video_dimensions")
    if not math.isfinite(opacity) or not .1 <= opacity <= 1:
        raise ValueError("invalid_watermark_opacity")
    return {"width": max(16, int(width * .14)), "right": int(width * .10),
            "bottom": int(height * .22), "opacity": opacity}


def render(source: Path, output: Path, logo: Path = LOGO, opacity: float = .75) -> dict:
    source, output, logo = source.resolve(strict=True), output.resolve(), logo.resolve(strict=True)
    if source == output or logo == output or output.exists():
        raise ValueError("output_must_be_new_file")
    if not source.is_file() or source.stat().st_size > 50 * 1024 * 1024:
        raise ValueError("video_file_limit")
    if logo.suffix.lower() != ".png" or logo.stat().st_size > 1024 * 1024:
        raise ValueError("logo_png_required")
    metadata = probe(source)
    video = next((s for s in metadata.get("streams", []) if s.get("codec_type") == "video"), None)
    duration = float(metadata.get("format", {}).get("duration", 0))
    if not video or not math.isfinite(duration) or not 0 < duration <= 180:
        raise ValueError("video_duration_limit")
    p = placement(int(video["width"]), int(video["height"]), opacity)
    # Local files only; arguments are never passed through a shell.
    graph = (f"[1:v]scale={p['width']}:-1,format=rgba,colorchannelmixer=aa={p['opacity']}[wm];"
             f"[0:v][wm]overlay=x=main_w-overlay_w-{p['right']}:"
             f"y=main_h-overlay_h-{p['bottom']}:eval=init:format=auto,"
             "pad=ceil(iw/2)*2:ceil(ih/2)*2,format=yuv420p[out]")
    command = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-n",
               "-protocol_whitelist", "file,pipe", "-i", str(source), "-i", str(logo),
               "-filter_complex_threads", "1", "-filter_complex", graph,
               "-map", "[out]", "-map", "0:a?", "-c:v", "libx264", "-preset", "medium",
               "-crf", "20", "-threads", "2", "-c:a", "aac", "-b:a", "128k",
               "-movflags", "+faststart", "-map_metadata", "-1", str(output)]
    try:
        subprocess.run(command, capture_output=True, check=True, timeout=240)
        checked = probe(output)
        if abs(float(checked["format"]["duration"]) - duration) > .3:
            raise ValueError("output_duration_mismatch")
        if not any(s.get("codec_type") == "video" for s in checked["streams"]):
            raise ValueError("output_video_missing")
        return checked
    except Exception:
        output.unlink(missing_ok=True)
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    print(json.dumps(render(args.source, args.output), ensure_ascii=False))
