# Private Telegram studio proof

After a reviewed Persian-subtitle preview, the Telegram callback offers a private narration preview. Confirmation is bound to the reviewed text, source and style revisions and chosen voice. The existing translation workflow is not part of the free voice pilot and its existing costs are disclosed separately.

The Edge worker needs a server-only free-test speech key, a server-configured workspace-owned voice, an owner reference for the pilot, the existing service and webhook secrets, and the renderer bearer token. Do not copy personal voice IDs, owner IDs, credentials or runtime bundles into the repository. Never enable this free preview for publishing or staff in general.

Persist MP3 bytes as bounded base64 parts in the private storage bucket and record their timing manifest last. Store the MP4 before sending it. The renderer can be restarted with cached audio; uncertain synthesis or delivery may not be repeated automatically. The implementation uses one-shot locks for each approved revision and separate claims for render and send.

The Render endpoint accepts a bounded binary packet with plain validated word timing data, MP3 and source MP4. It does not accept user ASS overrides or command strings. The current private pilot accepts reviewed vertical MP4 sources up to 60 seconds and a narration script up to 900 characters. The music bed is generated locally and omitted on sensitive topics.

Verification: unit tests for authorization, revised drafts, duplicate sends, resume after a failed render, ASS safety, packet parsing, and real FFmpeg output using synthetic media. A private real-link acceptance test is separate from tests run without consuming any credits.
