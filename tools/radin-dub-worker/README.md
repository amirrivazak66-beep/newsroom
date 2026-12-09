# Radin: full-frame Persian dub worker (draft integration)

The Telegram draft picker (PR #21) runs after the current private subtitle
preview. It replays cached voice samples for free. Selection only quotes in
toman. A distinct authorized click binds the chosen voice, source/style
revisions, script fingerprint and price to the job. The existing consent
module claims each paid generation once. A missing receipt is not a reason to
synthesize again. Developer-only service names are not in bot copy.

When speech is ready, run `finishStoredDub` with the service-role store, a
trusted current subtitle-preview loader and a private renderer adapter. Pass
only same-job assets. The consumer must resolve the already authenticated
input storage paths and supply actual verified width, height, aspect, duration
and video-track SHA-256. Store the generated file privately and exchange
opaque asset IDs, not public URLs. Recheck owner and source before Telegram
delivery. The delivery adapter loads only the registered private output and
uses Telegram sendDocument, returning the Telegram receipt without logging
tokens, paths, or actor identifiers. A timeout places delivery in send_unknown
and cannot cause a retry. The private destination is reverified by the
receipt. The worker stores the rendered music policy with the output and checks
it against the current preview before sending.

## Native renderer

Run the private worker with Python 3.11+ and FFmpeg/ffprobe. A container is
provided for mounting input and output storage in an authorized environment.
The renderer does not access the network. Provide the existing subtitle
master as an H.264 MP4, mono 24 kHz PCM WAV, and optional reviewed timing
anchors. Then pass the returned hashes and geometry to the server coordinator.
Inspect trusted Paths before invocation and run in a per-job scratch directory
with CPU, memory, process and time limits. Do not mount all application files.

```sh
python render_dub.py --video private-subtitled.mp4 --voice narration.wav \
  --output private-dub.mp4 --topic science --anchors approved-anchors.json
python -m unittest -v test_radin_dub.py
node --test test-radin-dub-finish.mjs test-radin-dub-store.mjs
```

Timing JSON is an array of contiguous input blocks:
`[{"start":0,"end":2,"at":0},{"start":2,"end":5,"at":4.3}]`.
Only quiet boundaries may be moved and all voice samples are carried through;
large differences without a reviewed plan stop instead of compressing the
image, accelerating the voice, or dropping speech. The original, already
subtitled video stream is copied and its packet hash, timestamps, duration and
display geometry verified. The optional original synthesized instrumental bed varies
by subject and is ducked under speech. Sensitive, crisis and obituary
categories are silent; a user may turn music off. No external soundtrack,
music service, or fee is involved.

## Activation gate

This change is not an enabled bot route. Before pilot activation, deploy the
private renderer to a reachable, trusted ongoing host, connect the Telegram
webhook to the authoritative preview/quote and the authenticated render worker,
verify private sample retrieval for both choices, and run a no-cost end-to-end
dry run with cached audio and MP4. Only then show a real quote for a new paid
trial. Do not silently use hosted video transforms that re-encode footage.
Keep the feature off unless all gates pass. No automatic channel publishing.

## Mard private pilot (not enabled)

`radin-mard-provider.mjs` fixes the ElevenLabs voice to Mard and the model to Eleven v4. One confirmed job sends the exact approved Persian lines in one request. It returns character-derived line timing for subsequent audio slicing; timing does not itself verify spoken words, pronunciation, or a render. If alignment is invalid, keep the audio for private review; do not generate again. No credentials or generated audio belong in GitHub or logs.

1. Confirm the subscription and this exact library voice are available to the actual account and obtain separate purchase authorization. Free API plans cannot use this library voice. Do not silently substitute a voice. Confirm any voice credit multiplier, per-model charges and quota before quoting a conservative ceiling.
2. In [ElevenLabs API Keys](https://elevenlabs.io/app/developers/api-keys), the account owner authorizes a dedicated key restricted to Text to Speech with the smallest practical credit limit. Store it as `ELEVENLABS_API_KEY` in the server secret store for the approved synthesis worker, not in Telegram, ChatGPT, GitHub or a frontend. Leave the feature gate off. Creating a key is not subscription approval.
3. For the live adapter, bind approval to the existing owner, chat, source/style revision, text/script fingerprint, voice/model and tariff. Atomically claim `queued` through the adapter's claim callback; never reset an ambiguous claim. Persist the MP3 and provider receipt privately and validate decode and measured duration before marking audio ready. Validate the spoken Persian against the subtitles, then use measured cue timings and the existing line plan. If the timeline needs to expand or the existing subtitles need re-rendering, do not accelerate narration or pretend the existing master is in sync.
4. First verify the full pipeline offline with cached fixtures. With separate approval for one three-line sample, verify live entitlement and timing, then audition the result privately. Do not enable the bot, produce a full paid job, or publish from this draft. Availability on the user's actual account is not verified by mocks.

Offline provider tests: `node --test test-radin-mard-provider.mjs`.

## Radin studio subtitle preset (approved example, draft integration)

Use `STUDIO_EDITORIAL_PROMPT` when generating a Persian first draft from the
transcript and observed opening scene. Bind the approved text and narration
quote to the same source/style revision. The hook cannot precede/contradict
what the picture shows. Keep facts and the user's approved language; remove
only sentence-ending full stops from the display, not questions or decimals.

The Mard adapter now includes word timestamps derived from the exact returned
alignment. Feed those into `renderStudioAss` only after verifying the actual
pronunciation/content and timeline. Run the helper and the final subtitle
render with FFmpeg's libass filter and the same Noto Sans Arabic font installation
(`fonts-noto-core` on Debian or Ubuntu). The helper measures the shaped line
before wrapping. Preview on the target aspect; the preset's
720×1280 canvas is the approved vertical design, not permission to crop all
source videos. Reflow/letterbox when appropriate and verify clean picture,
source geometry, contrast, safe positioning and scrolling rhythm. Do not layer
over the old burned Persian captions. Large type, black stroke, drop shadow,
spoken-word gold highlight, soft transitions and centered gold rule are fixed.

The required deployment path is: Telegram link/file → existing private
download/translation preview → approved hook and narration text → separate
toman cost confirmation → one private voice request → word-timed rendering with
the licensed or local original music bed ducked under speech → private MP4
receipt. The current patch does not expose a live callback. It does not purchase
an API plan or create keys; verify account authorization, queue changes, secure
server secret, dry-run, and one explicitly authorized end-to-end live test
before turning on any user-visible path.
