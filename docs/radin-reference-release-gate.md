# Reference fidelity: no generic fallback for designed forwards

The Telegram poster worker checks the visual inventory of **every** input, from one to ten, before rasterizing or sending a preview. This is format-based, not topic-based. Tables, maps, charts, diagrams, mixed designs, and numbered source layouts cannot be released by the plain photo/text renderer. Incomplete classification also stays in review. The persisted copy and source remain unchanged; no paid read is triggered by this decision. The established source-bound map renderer retains its single-slide lane but cannot authorize a whole album.

Regression: the two Buffett inputs were read, but the live renderer handed numbered copy to a card layout instead of rebuilding each illustration. The tests reproduce the collapse with a two-page series and force classification errors, including designed content on later slides and every input count 1–10.

This PR wires the production **source** poster entry point to the guard. It does not update the deployed edge bundle. This is a gate, not a universal illustrator: unimplemented families go to review. Before updating the running bot, add human-readable Telegram review text, validate the deployed bundle, and test intake, rendering, Story release, and old preview apply end to end. Do not silently release a previously generated generic asset.
