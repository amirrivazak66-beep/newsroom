# Editorial focal-subject preservation

## Intake and concept
When a source is person-, character-, place-, object-, or institution-led, record the named focal subject separately from its visual family and from the data. A portrait should not be inferred or generated as an identity from pixels alone. The verified name, image evidence/digest and revision must match the source, and a photographic asset needs traceable rights and credit. When there is no such subject, do not insert an unrelated person.

## Editorial design and rendering
The headline and caption retain the subject where it is central. Compose the chart/objects around the editorial subject; then check that the caption describes the graphics and actual scope, rather than recasting the copied numbers as a different story. Keep units, labels, proportions, source credit and the official logo. For persons, keep a recognizable photo clear of the chart labels and brand marks. Do not copy the full original image as a shortcut.

Use separately laid-out Telegram 1080 x 1350 and Instagram 1080 x 1920 outputs. Place the focal subject proportionally, respect each format's safe space, and verify its box from the rendered artifact. The guard checks evidence/asset identity, both dimensions, subject minimum size and overlap. Renderer/manual QA attestations must come from a trusted path, not generated metadata from the same model being checked. These checks complement the reference visual inventory and chart/table data checks.

## Approval
Present the exact proposed pair plus attribution to the editor first. Once approved, bind the hashes and caption to the same current reference and send to the private bot via the normal preview/apply pipeline. A preview is not a publish action. Without approval, do not replace the live item or send the artwork to Telegram.

This patch is the tested guard and baseline standard; enable it in the production review pipeline separately after editorial approval. Tests: `node --test tests/radin-visual-focal-subject.test.mjs`.
