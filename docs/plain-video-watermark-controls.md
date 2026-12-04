# Owner control of ordinary Telegram video watermarking

Watermarking ordinary Telegram videos now defaults to off for every owner and assistant. The central media service reads the setting only for `source_type=telegram`, a direct video file, and no applied subtitle job. A missing preference means off. It returns success with a skipped reason before cache/provider work and without changing the story or adding a logo. Images, Instagram media, generated-template exclusions, and subtitled-video watermark processing are unchanged.

Owners can open `🏷 واترمارک ویدیوی بدون زیرنویس` or `/video_watermark` in a private bot conversation. The panel separately lists their own account and active assistants, each with an explicit on/off action. Assistants cannot open or change this panel. The SQL write function is service-only, validates the target, records the acting owner, and inserts an audit event. Explicit set operations are safe against duplicate callback delivery.

Turning on consumes Cloudinary processing quota on subsequent video processing. Turning off does not remove a logo already burned into a file, invalidate cached file IDs, republish anything, alter original-source logos, or cancel an operation already in flight. Existing publication locks and receipts remain intact.

At deployment all accounts were confirmed disabled. Tests cover no-provider/no-file-change bypass, continued subtitle processing, active-target validation, owner-only UI and RPC access, account independence, and audit records.
