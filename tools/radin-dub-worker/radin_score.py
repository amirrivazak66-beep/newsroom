"""Generate an original, deterministic instrumental bed; no external inputs or API."""
import argparse
from array import array
import math
from pathlib import Path
import random
import sys
import wave

RATE = 24000
MAX_VIDEO_SECONDS = 180.15
STYLES = {
    # BPM, scale (relative pitches), warm pad amount, pulse amount
    "science": (96, (0, 3, 7, 10, 14), .19, .13),
    "economy": (88, (0, 4, 7, 9, 14), .24, .10),
    "sports": (124, (0, 3, 7, 12, 15), .10, .24),
    "culture": (77, (0, 4, 7, 11, 14), .30, .055),
    "general": (84, (0, 3, 7, 10, 12), .22, .09),
}
SILENT_SUBJECTS = frozenset({"crisis", "obituary", "sensitive"})


def score(topic, seconds, seed=7, rate=RATE):
    if (topic not in STYLES and topic not in SILENT_SUBJECTS) or not 0 < seconds <= MAX_VIDEO_SECONDS or rate != RATE:
        raise ValueError("invalid_music_request")
    n = round(seconds * rate)
    if topic in SILENT_SUBJECTS:
        return array("h", [0]) * n
    tempo, scale, pad, pulse = STYLES[topic]
    beat = 60 / tempo
    rng = random.Random(seed)
    roots = (0, -5, -2, -7)
    output = [0.0] * n

    def add(t, duration, semitone, volume, mode):
        lo = round(t * rate)
        size = min(n - lo, round(duration * rate))
        if size <= 0:
            return
        f = 130.8128 * 2 ** (semitone / 12)
        omega = math.tau * f / rate
        rise, fall = (max(1, round(.18 * rate)), max(1, round(.36 * rate))) if mode == "pad" else (160, max(1, size // 2))
        for i in range(size):
            env = min(1.0, i / rise, (size - i) / fall)
            if mode == "pad":
                s = .80 * math.sin(i * omega) + .20 * math.sin(i * omega * 2.003)
            elif mode == "pulse":
                s = math.sin(i * math.tau * (62 + 20 * math.exp(-i / 550)) / rate)
            else:
                s = .84 * math.sin(i * omega) + .16 * math.sin(2 * i * omega)
            output[lo + i] += s * env * volume

    bars = math.ceil(seconds / (beat * 4))
    for bar in range(bars):
        start = bar * beat * 4
        root = roots[bar % len(roots)]
        for interval in (scale[0], scale[1], scale[2]):
            add(start, beat * 4.12, root + interval, pad / 3, "pad")
        for j in (0, 2):
            add(start + beat * j, .18, 0, pulse * .55, "pulse")
        for j in (0.5, 1.5, 2.5, 3.25):
            i = rng.choice((1, 2, 3, 4))
            add(start + beat * j, beat * .67, 12 + root + scale[i], .085, "pluck")
    return array("h", (round(23500 * math.tanh(x) * min(1, i / (rate * .24), (n - i) / (rate * .9)))
                       for i, x in enumerate(output)))


def write(destination, values):
    with wave.open(str(destination), "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(RATE)
        if sys.byteorder != "little":
            values = values[:]
            values.byteswap()
        file.writeframes(values.tobytes())


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--topic", required=True, choices=sorted(set(STYLES) | SILENT_SUBJECTS))
    cli.add_argument("--seconds", required=True, type=float)
    cli.add_argument("--seed", type=int, default=7)
    cli.add_argument("--wav", type=Path, required=True)
    opt = cli.parse_args()
    write(opt.wav, score(opt.topic, opt.seconds, opt.seed))
