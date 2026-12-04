# Forwarded source cleanup and Radin publication signature

Telegram forwarded text removes the `@Akharinkhabar | akharinkhabar.ir` signature, including case variations, `www`, and HTTPS/path forms. Mention removal no longer consumes the preceding newline, so a signature separator cannot attach itself to the previous news paragraph. Other domain names and decimal numbers remain intact.

Cleanup runs on incoming forwarded content and again when building the final outgoing caption, including previously sealed payloads. Stored source metadata and editorial/publication receipt locks are not edited. Existing published channel messages are not modified or resent.

The official Radin destination receives the exact footer `📣 @RadinNews| khabarradin.ir` in normal news, native Instagram media, long Instagram caption fallback, and new infographic research captions. Previews remain marked unpublished, and other destinations retain their own channel footer.

The deployed change is limited to the Telegram webhook and publication function. Full graphic-worker and Instagram-import bundles are unchanged; these do not need deployment to enforce the final publication boundary.
