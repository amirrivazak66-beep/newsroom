// Draft helper. The caller must pass measured clips and verified transcripts from the approved subtitle revision.
// This helper neither calls a speech service nor authorizes changes to video duration.
export function planLiteralDub({ lines, videoDurationMs, minimumGapMs = 100 }) {
  const validMs = (v, min = 0) => Number.isSafeInteger(v) && v >= min && v <= 900000;
  if (!Array.isArray(lines) || !lines.length || lines.length > 200 ||
      !validMs(videoDurationMs, 1) || !validMs(minimumGapMs) || minimumGapMs > 1000) {
    throw new TypeError("invalid_dub_timeline");
  }
  let previousSourceEnd = 0;
  let previousDubEnd = 0;
  let previousAudioEnd = 0;
  const cues = lines.map((line, i) => {
    const { text, spokenText, startMs, endMs, narrationDurationMs } = line ?? {};
    if (typeof text !== "string" || !text.trim() || text.length > 500 ||
        !validMs(startMs) || !validMs(endMs, 1) || endMs <= startMs ||
        startMs < previousSourceEnd || endMs > videoDurationMs ||
        !validMs(narrationDurationMs, 1)) {
      throw new TypeError("invalid_dub_line");
    }
    // Normalize only whitespace and Unicode composition, not the words or punctuation.
    const normalize = s => s.normalize("NFC").replace(/\s+/gu, " ").trim();
    if (typeof spokenText !== "string" || normalize(text) !== normalize(spokenText)) {
      throw new Error("dub_line_text_mismatch");
    }
    previousSourceEnd = endMs;
    const sharedStart = Math.max(startMs, previousDubEnd, i === 0 ? 0 : previousAudioEnd + minimumGapMs);
    const sharedEnd = Math.max(endMs, sharedStart + narrationDurationMs);
    previousDubEnd = sharedEnd;
    previousAudioEnd = sharedStart + narrationDurationMs;
    return { text, startMs: sharedStart, endMs: sharedEnd, audioStartMs: sharedStart,
      audioEndMs: sharedStart + narrationDurationMs, sourceStartMs: startMs, sourceEndMs: endMs };
  });
  const extraMs = Math.max(0, previousDubEnd - videoDurationMs);
  return { status: extraMs ? "requires_longer_timeline" : "ready",
    subtitleRerender: cues.some(c => c.startMs !== c.sourceStartMs || c.endMs !== c.sourceEndMs),
    extraMs, cues };
}
