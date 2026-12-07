# Telegram narrator audition
From the current private Persian subtitle preview, open the free voice picker.
Listen uses a reviewed, pre-recorded Persian Telegram audio asset. It never
calls synthesis or the balance endpoint. Pick shows a server quote in toman.
Only Confirm queues that quote. The existing durable claim and one-job-per-
source-revision index prevent duplicated generation. Choose from 2–8 playable,
distinct voices; hide the entry point when fewer than two are approved or when
the narration worker is not enabled. Do not display provider brands to bot users.

To integrate, call voicePickerButton from the review keyboard and route the
rn1 callback to voicePickerCallback after existing Telegram webhook verification
and actor authorization. Provide the live private subtitle preview, enabled
service and tariffs, pinned approved bot-scoped Telegram audio file IDs, the
narration quote store, and the private sendMessage/sendAudio functions. Ack
Telegram callbacks using the existing webhook path. Keep synthesis out of
callback handlers and render/deliver privately via a separate bounded worker.
Do not enable until a second Persian preview is approved, the worker and tariffs
are validated in a private pilot, and failures cannot trigger billable retries.

Approved reference: Cedar private voice audition. Marin is a candidate, not an
approved sample. Keep the approved Cedar replay free; only create a new paid
voice audition with explicit cost consent. Full user content is not shared
during a voice audition.
