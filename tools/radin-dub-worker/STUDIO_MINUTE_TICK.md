# Independent one-minute studio cron

The authenticated studio tick must scan all six queue states: `studio_async_queued`, `studio_async_waiting`, `studio_async_dispatching`, `studio_bed_queued`, `studio_bed_waiting`, and `studio_bed_verified`. Omitting the bed states leaves original-music jobs queued forever while the cron appears healthy and reports zero work.

The scheduler POST body is `{"studio_tick":true}` and runs only when a studio queue row exists. Bed states are polled first; the isolated canary worker performs the original-bed extraction, then the private Edge Function continues the same approved job. Before ElevenLabs TTS, the provider checks the account is on the free tier, has enough remaining characters, and has usage-based overages disabled; otherwise it stops before the TTS request. The bot webhook treats each of the six states as in progress. Existing actor validation and immutable revision checks still apply.

The schedule runs once per minute, so polling adds at most about one minute per completed stage. The measured 37-second extraction took about 4 minutes 40 seconds on the free Render canary; queue delay should therefore be several minutes, not an unbounded wait.
