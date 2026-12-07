import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("reference image delivery accepts equivalent timestamps and rejects stale claims", () => {
 const source = readFileSync(new URL("./radin-reference-art-live.mjs", import.meta.url), "utf8");
 const helper = source.match(/function sameImageCheckpoint[\s\S]+?\n  }/)[0];
 const sameImageCheckpoint = new Function(helper+"\nreturn sameImageCheckpoint;")();
 const t="2026-01-01T10:00:00.925Z", digest="mock", row={updated_at:"2026-01-01T10:00:00.925+00:00",source_revision:2,provider_receipt:{radin_image_pilot:{phase:"raster_pending",quote:{digest}}}};
assert.equal(sameImageCheckpoint(row,t,digest,2),true);
assert.equal(sameImageCheckpoint({...row,updated_at:"2026-01-01T10:00:00.926+00:00"},t,digest,2),false);
assert.equal(sameImageCheckpoint(row,t,digest,3),false);
assert.equal(sameImageCheckpoint(row,t,"other",2),false);
assert.equal(sameImageCheckpoint(row,"invalid",digest,2),false);
assert.equal(sameImageCheckpoint({...row,provider_receipt:{radin_image_pilot:{phase:"ready",quote:{digest}}}},t,digest,2),false);
 assert.match(source, /\.eq\("updated_at",latestUpdated\)\.select\("\*"\)/);
});
