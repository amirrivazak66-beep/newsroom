# Radin studio: preserve source music (draft, not enabled)
 
The live studio creates a new music bed. This prototype optionally extracts the
source stereo audio, uses a locally provisioned [Demucs](https://github.com/facebookresearch/demucs)
HTDemucs model to isolate the non-vocal stem, and ducks that original bed under
replacement narration. Video duration and frame cadence are unchanged. Selection
is explicit via the renderer argument `original_bed_models`. Any failure in
that mode aborts without generating a substitute score. The HTTP handler does
not select this option; the current live path and existing files are unchanged.

## Tests and limit

- Four local unit checks pass: the original bed comes from the non-vocal stem;
  a missing stem, invalid model digest, or timeout is not silently replaced.
- Local CPU proof on a synthetic 12 s black video with separately known English
  narration and stereo notes: PCM bed duration exactly 12.000 s, peak child RSS
  1,791,544 KiB, wall time 35.8 s. The regression projected onto the known source
  tracks estimated speech amplitude at 0.034 and music amplitude at 0.965 relative
  to their inputs; this is a fixture measurement, not a guarantee of speech
  removal on live recordings. With the replacement audio and isolated bed, the
  FFmpeg smoke mux returned one picture stream, one audio stream, and 12.000 s.
- Test packages: Demucs 4.0.1, torch/torchaudio 2.5.1 CPU, and soundfile 0.13.1 on
  a disposable test environment only. The official weight tested was
  `955717e8-8726e21a.th`; the module checks its full digest and manifest.
- Render Free has 512 MB; this tested process already exceeds it on a short
  clip. Do not select this mode on the current service. The measurements don't
  extrapolate to other models or production clips.

## Activation gate

Provision and benchmark a separate worker capable of the measured peak plus
headroom (do not change the live Render plan without approval). Use a supported
and audited runtime. Separate and save the original bed before charging for or
starting new voice synthesis; store it under a mode- and input-specific identity
so it is not confused with an old synthetic-bed output. A failed or unreviewable
separation should stay private, reuse any previously approved narration, and
never use substitute music or auto-publish. Review representative clips for
remaining speech and background loss before enabling a Telegram option.
