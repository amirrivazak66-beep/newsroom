# Independent one-minute studio cron

Use the applied migration with the authenticated video Edge route described by the adjacent patch. It has a distinct cron name and does not change or rely on the subtitle worker's queue. The scheduler POST body is `{\"studio_tick\":true}` and it is gated by studio jobs only. The handler never invokes transcription, translation or narration. The bot webhook treats studio_async_queued, studio_async_waiting, and studio_async_dispatching as in progress. Existing actor validation and immutable revision still apply.
