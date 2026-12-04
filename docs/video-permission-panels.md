# Separate logo and Persian subtitle controls

The owner menu now exposes two independent entries:

- `🏷 لوگو و واترمارک ویدیوهای فورواردی تلگرام` (`/video_watermark`, `wmv:*`) controls only adding a logo to ordinary Telegram video files without an applied subtitle job. Existing settings remain intact; a missing preference is off.
- `📝 فعال‌سازی زیرنویس ویدیوهای زبان فارسی` (`/persian_subtitles`, `psv:*`) controls permission to process Persian speech. It does not activate logos or change English Instagram translation access. Owners default on and assistants default off; explicit overrides may disable the owner or enable individual active assistants.

Only an owner in their private chat may change either setting. Every account is shown separately. Both panels explain scope, costs, defaults and next steps, and link to each other. Old watermark menu text/callbacks continue to work. A separate service-only permission table and audited SQL setter prevent one setting from altering the other.

Persian permission is checked before downstream translation/render/delivery, after initial transcription detects Persian, during render-only recovery, and again when applying a result. Lookup errors stop processing. Activation does not start paid work automatically; an existing stopped job may be explicitly confirmed again after permission is granted, reusing cached transcription where available. Normal AI budget, source checks and the shared long-video quota remain in force.
