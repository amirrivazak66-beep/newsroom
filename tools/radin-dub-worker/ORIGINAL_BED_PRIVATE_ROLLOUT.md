# Original-music option: guarded rollout draft

This branch is not the Render deploy branch. It preserves the previous studio
option. The new private owner-only option has three independent off-by-default
switches: separate MDX build venv, Render runtime flag, and matching Supabase
webhook/studio flags. Do not turn on the Telegram flags before the processor
passes an authenticated end-to-end canary.

The choice is bound to the approved revision. The worker first separates the
original bed, serializes access with the existing renderer slot, checks a
conservative per-process-tree memory budget, and stores the length-checked bed
in a private signed bucket. Voice synthesis does not start until this artifact
exists. The mix accepts only that exact per-job signed bed, produces a distinct
output name, never maps the source speech directly and never falls back to new
music. Existing voice, render and delivery receipts still gate duplicate calls.
No public send is introduced.

Tests in this commit: Render request contracts for old/new, cross-actor,
cross-origin and cross-bucket rejection, and disabled default; Python
compilation and Edge bundle syntax. Earlier draft tests exercised a real
60-second serial studio mux and the OOM guard. The two real reel checks only
verified separation in an isolated computer, not production Telegram delivery.

Remaining release gate: test private bucket upload and read with short-lived
signed URLs on a non-production worker, actual Render free workload time and
combined process memory, async resume and Telegram receipt. Use only a
synthetic or explicitly approved 37-second clip, do not publish or spend money.
Credit UVR developers Anjok07 and aufr33 for the upstream model. No model or
private media is committed. Never enable the flag on an unverified Render build.
