# Render private smoke test

This optional HTTPS wrapper accepts an already subtitled video and previously generated
narration; it does not expose a production bot route, call an AI API, attach SRT to
unsubtitled footage, or publish anything.

Render Web Service: Docker, root directory `tools/radin-dub-worker`, Dockerfile
`./Dockerfile.render`, health check `/healthz`, Free compute for one short job at
a time. Configure a random ASCII `RADIN_RENDER_TOKEN` of at least 32 characters as
a deployment secret; do not enter any provider credentials into this service.

POST `/v1/render` with that bearer token, Content-Type application/zip, and a standard
ZIP_STORED archive consisting of video.mp4 (H.264 MP4), voice.wav (24 kHz mono PCM)
and optional anchors.json. X-Radin-Topic optionally selects general, science,
economy, culture, or sports. It replies with an MP4 only after the renderer verifies
video geometry and packet equality. Unauthenticated requests and oversized bodies
are rejected. Files are discarded when each request ends. Do not retry unknown or
timed-out paid operations. The container has no bot/database token and persists
no private media.

Before rollout run HTTPS health and unauthorized-request checks, render one private
saved test, measure performance, then test Telegram handoff with the verified owner.
Cold starts and the 120 second render timeout are real limits on free compute.
This pilot does not replace Cloudinary yet or modify the bot's live configuration.

## Optional subtitle-only pilot

POST /v1/subtitles with the same bearer token and application/octet-stream:
four bytes unsigned big-endian UTF-8 SRT length, that many bytes of SRT, then the
MP4. It accepts a maximum 20 MiB and 60 seconds, 48 cues, and the plain preview
style. The worker burns subtitles into H.264, returns private MP4 with sound if
present in the original, and does not change the existing narration endpoint.
Only one render runs at a time; files are temporary. Test with
`python -m unittest -v test_subtitle_pilot` from this directory.
