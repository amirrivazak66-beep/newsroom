# Prompt-directed OpenAI reference artwork pilot

The existing newsroom creative worker uses the Image Edit API for background illustrations without text. It is not the Instagram source-layout renderer. This module is a separate single-output reference-edit path: take the saved media and existing translated rows, plus the operator's art direction, and request one real image from OpenAI's Image Edit API. It does not substitute the native SVG compositor for the model edit.

Required before enabling this in the bot: show the estimated cost in toman and require a click tied to the exact prompt, source hash, job and revision. The host must atomically claim that authorization and reserve the budget, then persist an output receipt and settle usage. Estimate is not an API guarantee; keep uncertain provider outcomes blocked from retry. Send privately and leave release or publication separate. Do not silently run this on every incoming link.

The API output is marked for visual review. Layout, source numbers, Persian typography and attribution must still be checked before release; the image model can make mistakes. Tests use a fake transport and no real spend. Only one portrait, landscape or square edit per quote and up to three bounded reference inputs are enabled in the adapter. Optional final framing for Telegram and Instagram must pin the same generated version.

Primary API reference: https://developers.openai.com/api/reference/resources/images/methods/edit
