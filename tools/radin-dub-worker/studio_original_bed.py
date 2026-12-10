"""Opt-in only: split source narration from the source bed. No synthetic fallback."""
from pathlib import Path
import hashlib
import math
import subprocess
import sys
import wave

MODEL = "htdemucs"
MODEL_WEIGHT = "955717e8-8726e21a.th"
MODEL_SHA256 = "8726e21a993978c7ba086d3872e7608d7d5bfca646ca4aca459ffda844faa8b4"
MODEL_MANIFEST = "models: ['955717e8']\n"
MAX_SECONDS = 60.0
MAX_WAV_BYTES = 16 * 1024 * 1024

class OriginalBedError(ValueError):
    """Sanitized reason. Never include a URL, source name, or subprocess args."""

def _run(args, directory, seconds, runner):
    try:
        runner(args, cwd=directory, check=True, timeout=seconds,
               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except subprocess.TimeoutExpired as e:
        raise OriginalBedError("original_bed_timeout") from e
    except (OSError, subprocess.SubprocessError) as e:
        raise OriginalBedError("original_bed_processing_failed") from e

def _wav(path, duration):
    try:
        if not 44 <= path.stat().st_size <= MAX_WAV_BYTES:
            raise OriginalBedError("original_bed_invalid")
        with wave.open(str(path), "rb") as wav:
            seconds = wav.getnframes() / wav.getframerate()
            if wav.getnchannels() != 2 or wav.getsampwidth() != 2 or wav.getframerate() != 44100 or abs(seconds-duration) > .12:
                raise OriginalBedError("original_bed_invalid")
    except (OSError, EOFError, wave.Error, ZeroDivisionError) as e:
        raise OriginalBedError("original_bed_invalid") from e

def prepare_original_bed(root: Path, duration: float, *, models: Path, runner=subprocess.run):
    """Render a same-duration stereo music/ambience stem. Individual source clips still need audition."""
    if not math.isfinite(duration) or not 1 <= duration <= MAX_SECONDS:
        raise OriginalBedError("original_bed_duration")
    try:
        if not models.is_absolute() or (models / (MODEL + ".yaml")).read_text(encoding="utf-8") != MODEL_MANIFEST:
            raise OriginalBedError("original_bed_model_unavailable")
        with (models / MODEL_WEIGHT).open("rb") as weights:
            if hashlib.file_digest(weights,"sha256").hexdigest() != MODEL_SHA256:
                raise OriginalBedError("original_bed_model_unavailable")
    except (OSError, EOFError, UnicodeError) as e:
        raise OriginalBedError("original_bed_model_unavailable") from e
    stage = root / "bed-work"
    stage.mkdir(exist_ok=False)
    source = stage / "source.wav"
    _run(["ffmpeg","-v","error","-nostdin","-protocol_whitelist","file","-f","mov","-i","video.mp4",
          "-map","0:a:0","-vn","-af","apad=whole_dur="+str(duration),"-t",str(duration),"-ac","2","-ar","44100","-c:a","pcm_s16le",str(source)],
          root,25,runner)
    _wav(source,duration)
    output = stage / "split"
    _run([sys.executable,"-m","demucs","--device","cpu","--two-stems","vocals","--shifts","0",
          "--segment","3","-j","1","--repo",str(models),"-n",MODEL,"-o",str(output),str(source)],
          root,180,runner)
    separated = output / MODEL / "source" / "no_vocals.wav"
    _wav(separated,duration)
    bed = root / "bed.wav"
    separated.replace(bed)
    return bed
