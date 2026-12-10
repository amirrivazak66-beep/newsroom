# Lightweight studio bed separation benchmark (not deployed)

Tested outside Render and Telegram on a 12-second synthetic fixture with
known English speech and independently generated stereo music. A mono variant
and a 60-second repeated fixture verify behavior and memory independently.
No private media or model weight is stored here.

| Variant | Clip | Peak RSS (MiB) | Local wall time | Music gain | Speech gain magnitude |
|---|---:|---:|---:|---:|---:|
| HTDemucs baseline | 12 s | 1750 | 35.8 s | 0.965 | 0.0344 |
| MDX Inst HQ3 ONNX | 12 s | 1313 | 13.9 s | 0.970 | 0.0032 |
| MDX 1_9703 at 256 frames | 12 s | 655 | 4.8 s | 0.993 | 0.0047 |
| MDX 1_9703 at 64 frames | 12 s | 253 | 4.6 s | 0.992 | 0.0024 |
| MDX 1_9703 at 64 frames, mono mixture | 12 s | 258 | 5.5 s | 0.971 | 0.0024 |
| MDX 1_9703 at 64 frames | 60 s | 305 | 22.2 s | n/a | n/a |
| Stereo side subtraction | 12 s | not measured | n/a | 0.258 | 0.0002 |

Gains are amplitude projections against known sources, not speech intelligibility
scores or a production guarantee. 60 s output retained the exact duration and two
PCM channels. The 64-frame model leaves memory headroom for a *standalone*
separation process against the [512 MB Render Free
limit](https://render.com/docs/compute-plans), but it has not been tested with
Render's 0.1 CPU, concurrent requests, or the renderer's resident memory.

## Reproduce

Tested with Python 3.12, numpy 2.3.5, scipy, onnxruntime 1.23.2, onnx 1.20.1 for
the prepare step. Obtain `UVR_MDXNET_1_9703.onnx` from the [upstream-listed
model release](https://github.com/TRvlvr/model_repo/releases/tag/all_public_uvr_models).
Both the upstream and derived 64-frame model hashes are checked; learned weights
are unchanged. Use a disposable offline worker after provisioning weights.

```sh
python bench_original_bed_mdx.py prepare UVR_MDXNET_1_9703.onnx radin-mdx64.onnx
ffmpeg -v error -i sample.mp4 -vn -ac 2 -ar 44100 -c:a pcm_s16le input.wav
OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python bench_original_bed_mdx.py radin-mdx64.onnx input.wav bed.wav
```

## Next live test gate

Run one separation at a time in a short-lived subprocess before new narration
synthesis, record the checkpoint in durable storage, wait for the process to
exit, then hand the bed to FFmpeg. Use a dedicated test instance or isolate the
canary; measure end-to-end memory and queue times under the Render limits.
Keep the source and confirmed narration on a failed job, never automatically
repeat a billed step, and never swap in unrelated music. Review real mono and
stereo social videos with speech, music, and sound effects before exposing the
Telegram option. No production service or paid plan was changed.
