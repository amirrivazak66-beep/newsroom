# Radin narration render preflight (no live provider calls)

The worker accepts a local video and a local, approved Persian voice track. It never
downloads or generates paid assets. It replaces the source audio. If needed, it
slows the picture only. Large duration mismatches require script review. The optional
licensed local music is ducked when the narrator speaks. The renderer does not
choose music, create translated subtitle cues, or synchronize word timings;
existing burned subtitles move with the picture and need editorial QA.

## Direct-provider rollout gate

The already-authorized ChatGPT Hoosha connector is not a Radin server credential.
Confirm the official Hoosha (hoosha.ai, not hooshi.ai) integration for a server:
server authorization, Nima/Persian voice support, exact account tariff/quote,
idempotency or job lookup, output retention and job/audio delivery. A public
unauthenticated MCP check from the development host was denied; do not guess an
endpoint or copy the browser session. Keep the bot toggle off until the exact
contract and secret storage are verified.

Use the existing staged narration policy (newsroom PR #17) for quote, explicit
confirmation, input revision binding and single claim. Request only the approved
translated text from the voice provider. On unknown status, look up the same
receipt; never blindly resubmit. Compose and validate the MP4, return privately to
the requesting manager and record Telegram confirmation without publishing. Put
pre-recorded samples behind the voice choices, never bill an audition. Assign
music only from a vetted rights-cleared catalog and bind the chosen track to the
render request.

Run `python3 -m unittest -v` in this directory. For a private integration preview:
`python3 render.py --video approved.mp4 --voice approved.mp3 --output preview.mp4`.
Host workers must supply process isolation, approved private object storage and
resource/time limits. Add account-linked QA before enabling the user button.
