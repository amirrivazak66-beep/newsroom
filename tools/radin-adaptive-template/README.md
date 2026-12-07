# Radin adaptive editorial template (private preview)
The approved outer layout is independent of the editorial topic and of the source
graphic: cream paper, rounded frame, official logo, RTL tag and title hierarchy,
numbered grid, attribution and signature, branded channel/site bar. The story is
laid out independently with larger imagery and ornamental safe-area fields. The
topic changes accent and editorial content, not the brand anatomy. The approved
logo tile comes directly from the user’s Radin template; its original pixels and
navy background are locked by SHA-256. The warm nutrition paper colors are
sampled from that same approved reference.

Pass an already reviewed plan and locally rebuilt visual assets; no downloader,
network request, AI, publication or billing lives in this renderer. Do not copy
an entire forwarded slide into the image slot. For a visual reference, enforce
the visual-contract evidence for all 1–10 input slides before preparing this
plan. No missing illustration falls back silently to the text-only layout.
For a true text-only item, omit artwork, use explicit topical titles and copy,
and leave the clean body layout without stock imagery. Numbered entries may
synthesize more than one source slide; the upstream visual contract still covers
all source slides and proves that a meaningful visual has not been dropped.
Health-source notes are editorial inputs, not generated advice.

Python 3.11+, Pillow with libraqm, NotoSansArabic regular and bold TTFs and DejaVu
Sans (Debian packages fonts-noto-core and fonts-dejavu-core).
Preview runner:
```sh
python render_editorial.py plan.json --assets ./reviewed-art \
  --fonts /usr/share/fonts/truetype/noto --out ./preview-media
python -m unittest -v
```
Plan example: `{"headline_parts":["ایده‌های کوتاه","برای مرور خبر"],"tag":"جامعه",
"topic":"social","input_mode":"text","entries":[{"title":"موضوع","body":"یک توضیح کوتاه"}]}`.
For visual mode supply an image asset per entry (PNG, JPG, WEBP filenames
relative to the trusted assets directory). Optionally add source (verified
attribution handle) and note. Outputs require human review. This tool is not
wired into the live Telegram bot; enabling needs the existing identity checks,
trusted visual-inventory/plan adapter, private deliverer, and a dry run.
