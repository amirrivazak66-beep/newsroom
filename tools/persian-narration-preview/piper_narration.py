"""Offline prototype: approved Persian text + local video -> preview MP4."""
import argparse
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import wave

VOICES = {"amir": "fa_IR-amir-medium", "ganji": "fa_IR-ganji-medium"}
MAX_SECONDS = 180.0
MAX_INPUT = 40 * 1024 * 1024


def run(*args, **kwargs):
    return subprocess.run(args, check=True, timeout=180, **kwargs)


def approved_text(text):
    text = text.strip().replace("\r\n", "\n")
    if not text or len(text) > 4000 or not re.search("[آ-ی]", text):
        raise ValueError("invalid_persian_text")
    return text


def duration(path):
    out = run("ffprobe", "-v", "error", "-protocol_whitelist", "file",
              "-show_entries", "format=duration:stream=codec_type",
              "-of", "json", str(path), capture_output=True, text=True)
    data = json.loads(out.stdout)
    seconds = float(data["format"]["duration"])
    if not any(s.get("codec_type") == "video" for s in data["streams"]):
        raise ValueError("invalid_video")
    if not math.isfinite(seconds) or not 0 < seconds <= MAX_SECONDS + .25:
        raise ValueError("invalid_video_duration")
    return seconds


def speech_duration(path):
    with wave.open(str(path), "rb") as wav:
        if wav.getnchannels() != 1 or wav.getsampwidth() != 2 or not wav.getnframes():
            raise ValueError("invalid_narration_audio")
        return wav.getnframes() / wav.getframerate()


def preview_frame_extension(video_seconds, voice_seconds):
    if not 0 < video_seconds <= MAX_SECONDS or not 0 < voice_seconds <= MAX_SECONDS:
        raise ValueError("invalid_duration")
    extension = max(0.0, voice_seconds + .2 - video_seconds)
    if video_seconds + extension > MAX_SECONDS or extension > min(10.0, video_seconds * .25):
        raise ValueError("needs_shorter_approved_script")
    return extension


def synthesize(text, voice, model_dir, output):
    model = model_dir / (VOICES[voice] + ".onnx")
    if not model.is_file() or not model.with_suffix(".onnx.json").is_file():
        raise ValueError("voice_not_installed")
    run(sys.executable, "-m", "piper", "-m", str(model), "-f", str(output),
        "--length-scale", "1.12", "--sentence-silence", "0.22",
        input=approved_text(text), text=True, capture_output=True)


def compose(video, narration, output):
    if not 0 < video.stat().st_size <= MAX_INPUT:
        raise ValueError("unsupported_video_size")
    if output.exists():
        raise ValueError("output_exists")
    video_seconds = duration(video)
    voice_seconds = speech_duration(narration)
    extension = preview_frame_extension(video_seconds, voice_seconds)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        target = Path(tmp) / "preview.mp4"
        run("ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file",
            "-i", str(video), "-protocol_whitelist", "file", "-i", str(narration),
            "-map", "0:v:0", "-map", "1:a:0", "-map_metadata", "-1", "-map_chapters", "-1",
            "-vf", f"tpad=stop_mode=clone:stop_duration={extension:.4f},scale=w='min(iw,1080)':h=-2:force_divisible_by=2",
            "-af", "apad", "-t", f"{video_seconds + extension:.4f}", "-sn", "-dn",
            "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(target),
            capture_output=True)
        if abs(duration(target) - (video_seconds + extension)) > .2:
            raise ValueError("invalid_preview_duration")
        if not 0 < target.stat().st_size <= MAX_INPUT:
            raise ValueError("preview_size_limit")
        os.link(target, output)  # Atomic, and never overwrites an existing file.


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--text", type=Path, required=True)
    parser.add_argument("--voice", choices=VOICES, required=True)
    parser.add_argument("--model-dir", type=Path, required=True)
    parser.add_argument("--video", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output = args.output.resolve()
    text = args.text.resolve()
    if text.stat().st_size > 16000:
        raise ValueError("text_too_large")
    if args.output.exists() or args.output.suffix.lower() != (".mp4" if args.video else ".wav"):
        raise ValueError("invalid_output_path")
    with tempfile.TemporaryDirectory(dir=args.output.parent) as tmp:
        wav = Path(tmp) / "voice.wav"
        synthesize(text.read_text(encoding="utf-8"), args.voice, args.model_dir.resolve(), wav)
        if args.video:
            compose(args.video.resolve(), wav, args.output)
        else:
            if speech_duration(wav) > MAX_SECONDS:
                raise ValueError("invalid_narration_duration")
            os.link(wav, args.output)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, wave.Error, OSError, subprocess.SubprocessError) as err:
        code = str(err) if type(err) is ValueError and re.fullmatch("[a-z_]+", str(err)) else "local_narration_failed"
        sys.exit(code)
