# Radin async studio rendering

The existing authenticated video cron invokes the studio Edge endpoint every minute with `{"action":"tick"}` using the existing service and webhook credentials, after validating its cron secret. Studio records its queue state in bot_activity, keyed by actor, source and exact approved translation revision. No usage credits are spent by tick or resume. New provider audio is saved before queueing.

Render receives only scoped, short-lived storage URLs through the existing authenticated service. Its resident worker assembles the cached chunks, renders FFmpeg without holding open the Edge HTTP request, and writes the immutable output. The next cron tick checks storage first, then sends one private Telegram preview. Storage absence, ambiguous send, exhaustion and configuration errors remain distinct. The automatic path never publishes or repeats synthesis.

Every tick should invoke the studio Edge using the same internal authorization headers already used by the bot, without exposing those credentials to clients. Old already-approved jobs may be migrated to queued only when their original saved manifest and synthesis receipt exist and no delivery lock or artifact was recorded. Do not retry unknown Telegram delivery.
