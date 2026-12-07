# Explicit queue click under manual-only policy

Previous bot route acknowledged editorial approval, then called bulk queue fill. In manual-only mode that fill intentionally returned zero, making the confirmation misleading. A click now concurrently locks the queue plus selected revision, approves only that story, and reserves the next compatible free slot as a manual schedule. It does not enroll any other draft or claim publication. Duplicate clicks preserve the original schedule; a changed revision, unsupported preview, full queue, expired source, or existing conflicting schedule never looks like a successful schedule. If automated publishing is paused, the time is stored and the bot reports the pause.

Previously unknown publication attempts remain untouched and cannot be scheduled again. Their old slots are not active capacity. The configured queue cap and cadence still apply to actual scheduled or in-flight work. The existing per-minute scheduled publisher claims the opted-in item when due. Portal and callback publishing still use the existing revision/audience controls.

`tests/radin-explicit-queue-rollback.sql` exercises the real function in an isolated rollback. It leaves no rows and deliberately checks a future item cannot be claimed yet. Run only on an authorized instance with no active capacity saturation.
