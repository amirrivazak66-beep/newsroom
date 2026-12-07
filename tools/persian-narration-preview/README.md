# Local Persian narration preview (Piper)

Isolated and opt-in. This prototype neither calls Microsoft nor sends editorial text
to a speech API. It does not activate a Telegram feature, add a billing rule, or
publish. Host compute is not necessarily free.

## Run
Requires Python 3.10+ and FFmpeg/ffprobe with H.264 and AAC support.

```sh
python3 -m venv .venv
.venv/bin/pip install piper-tts==1.9.0
mkdir -p voices
(cd voices && ../.venv/bin/python -m piper.download_voices fa_IR-amir-medium fa_IR-ganji-medium)
.venv/bin/python piper_narration.py --voice amir --model-dir voices --text approved-fa.txt --video already-subtitled.mp4 --output private-preview.mp4
python3 -m unittest -v
```

Omit `--video` and use a `.wav` output to make a one-time voice sample.
Use the approved Persian script, not the original post URL as input. Use video
with already-verified burned subtitles if subtitles must appear. This prototype
replaces source audio and preserves as-is any subtitle pixels; it does not align
subtitle cues to the new speech or add music. It never speeds up or cuts the
speech. When necessary it can hold the final frame briefly, otherwise asks for
a shorter approved script. Outputs are local and never overwrite an existing
file.

Before rollout: review pronunciation and voice quality, verify code/model
licenses, pin verified model hashes in the worker image, run an always-on
private CPU worker with outbound access limited to the approved job/storage
integration and no ability to publish; impose host-level CPU, memory, disk,
concurrency and input limits. Consume only authorized jobs with a unique claim,
source revision and voice bound to the existing price-confirmation flow. Store
and hand back the private MP4 with receipts; do not generate or send twice on an
uncertain result. Keep preview samples cached and independent of paid approval.
Add subtitle synchronization and optional licensed music with speech ducking
before advertising those as supported.

[Piper](https://github.com/OHF-Voice/piper1-gpl) ·
[Voice 01 model card](https://github.com/rhasspy/piper-samples/blob/master/samples/fa/fa_IR/amir/medium/MODEL_CARD) ·
[Voice 02 model card](https://github.com/rhasspy/piper-samples/blob/master/samples/fa/fa_IR/ganji/medium/MODEL_CARD)
