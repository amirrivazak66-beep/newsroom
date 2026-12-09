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
Do not enable until the two exact reviewed sample assets are both registered, the worker and tariffs
are validated in a private pilot, and failures cannot trigger billable retries.

Cedar and Marin: the previously played Persian clips are approved for the owner's private
pilot only. This does not approve any new speech generation, a charge, activation for
other bot users, or public publishing. Reuse the exact cached clips; if they are missing,
request the existing assets instead of silently generating replacements.
