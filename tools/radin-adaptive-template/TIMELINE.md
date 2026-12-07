# Reviewed step timeline renderer

Use only for references a reviewer has actually identified as a repeated rising stage graphic. This tool is not an image classifier. It takes three to six verified steps in their original order, Persian text, one appropriate icon per step (with an explicit generic fallback), source attribution, and the locked official brand logo. Columns rise from right to left; the legend should state that height encodes order, not measured values. Never use this for quantitative bar charts, arbitrary picture collages, or ambiguous references.

Profiles: 1080 x 1350 and 1080 x 1920. Requires Python, Pillow with RAQM, Noto Sans Arabic, and DejaVu Sans. Usage: `python timeline_editorial.py reviewed.json brand-reference-logo.png output.png --height 1350`. Input keys: title, subtitle, topic, key, stage_prefix, legend, source, stages (array of number, body, icon). Tests: `python -m unittest -v test_timeline_editorial`.

This is a private review renderer only. It does not read from Telegram, call a paid provider, change a job state, or publish. Do not clear the live visual hold until a version-matched reviewed plan and its real rendered output pass checks.
