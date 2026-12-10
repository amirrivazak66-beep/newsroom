# Sequential studio render canary (local only)
 
This test executes real FFmpeg decoding, pinned MDX source-stem separation,
and the existing studio word-by-word FFmpeg renderer as sequential child
processes. It never uses an ElevenLabs token, an incoming webhook, private
storage, or Telegram. It does not activate the draft on Render.

Observed on a 60-second synthetic portrait fixture, 720x1280 at 24 fps:

- Decode: 0.13 s and 35.0 MiB observed peak process-tree RSS.
- Separate: 19.9 s and 313.7 MiB observed peak process-tree RSS.
- Subtitle, logo and replacement-audio mux: 4.69 s and 140.6 MiB observed peak.
- Output probe verified 60.000 s, 720x1280, 24 fps, one picture and one audio
  stream. Original video and replacement-audio fixture stayed byte-identical.
- With a deliberately too-low 190 MiB watchdog cap the heavier step was
  stopped, source and replacement voice were unchanged, and no MP4 was
  produced. This is a conservative polled RSS guard, not a Linux cgroup limit.
- Test cap was 400 MiB per process tree to leave room for a service parent.
  Render's own resident load, free CPU quota and shared requests were not
  present and these timings are not production estimates.

For a real bot pilot the next gate is a durable, input-revision-specific bed
checkpoint before synthesized voice, plus an authenticated bounded private
job, a real sample, and a check of combined instance memory. Do not select
synthetic music on a failure; notify the user and retain inputs, checkpoints
and approved audio. Publication still needs explicit confirmation.
