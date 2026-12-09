// Draft. Wire only behind the private narration queue after a separately approved tariff.
export const MARD_VOICE_ID = "vJZ82xJdoy9JqX5RmoBD";
export const MARD_MODEL = "eleven_v4";
const endpoint = "https://api.elevenlabs.io/v1/text-to-speech/" + MARD_VOICE_ID +
  "/with-timestamps?output_format=mp3_44100_128";
const fail = code => { throw new Error(code); };
const isMoney = v => Number.isSafeInteger(v) && v > 0;
const maxEncodedAudio = 8 * 1024 * 1024;

function getLines(lines) {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 48 ||
      lines.some(line => typeof line !== "string" || !line.trim() || line !== line.trim() ||
        line.length > 500 || /[\u0000-\u001f\[\]]/u.test(line))) fail("mard_invalid_lines");
  if (Array.from(lines.join("\n")).length > 3600) fail("mard_text_too_long");
  return lines;
}

// Provider alignment is not transcription or proof of a correct pronunciation.
// Use the original-text alignment and require the precise approved input.
export function readMardAlignment(lines, alignment) {
  const text = getLines(lines).join("\n");
  const chars = Array.from(text);
  const c = alignment?.characters, s = alignment?.character_start_times_seconds;
  const e = alignment?.character_end_times_seconds;
  if (![c,s,e].every(a => Array.isArray(a) && a.length === chars.length))
    fail("mard_alignment_invalid");
  let previousStart = 0, previousEnd = 0;
  for (let i=0; i<chars.length; i++) {
    if (chars[i] !== c[i] || !Number.isFinite(s[i]) || !Number.isFinite(e[i]) ||
      s[i] < previousStart || e[i] < s[i] || e[i] < previousEnd || e[i] > 300)
      fail("mard_alignment_invalid");
    previousStart = s[i];
    previousEnd = e[i];
  }
  let index = 0, previousLineEnd = 0;
  return lines.map(line => {
    const length = Array.from(line).length;
    const startMs = Math.round(s[index] * 1000), endMs = Math.round(e[index + length - 1] * 1000);
    const lineStart = index;
    const words = Array.from(line.matchAll(/\S+/gu), token => {
      const first = lineStart + Array.from(line.slice(0, token.index)).length;
      const last = first + Array.from(token[0]).length - 1;
      const startMs = Math.round(s[first] * 1000), endMs = Math.round(e[last] * 1000);
      if (endMs < startMs + 10) fail("mard_alignment_invalid");
      return {text:token[0],startMs,endMs};
    });
    index += length + 1;
    if (startMs < previousLineEnd || endMs <= startMs) fail("mard_alignment_invalid");
    previousLineEnd = endMs;
    return { text: line, startMs, endMs, words };
  });
}

// Authorization, revisions and tariff are trusted server records, never Telegram callback data.
// claim must atomically consume this specific queued job once; do not clear it on ambiguous failure.
// save must durably persist private audio before changing state. This adapter does not publish.
export async function synthesizeApprovedMard({
  enabled, apiKey, approval, lines, claim, save, fetchImpl = globalThis.fetch
}) {
  if (enabled !== true) fail("mard_disabled");
  if (typeof apiKey !== "string" || !apiKey.trim()) fail("mard_secret_missing");
  const currentLines = [...getLines(lines)], text = currentLines.join("\n");
  if (approval?.state !== "queued" || approval?.private !== true ||
      approval?.voice !== MARD_VOICE_ID || approval?.model !== MARD_MODEL ||
      approval?.approvedText !== text || !isMoney(approval?.verifiedPriceCeilingToman) ||
      !isMoney(approval?.maxToman) || approval.verifiedPriceCeilingToman > approval.maxToman)
    fail("mard_approval_invalid");
  if (typeof claim !== "function" || typeof save !== "function" || typeof fetchImpl !== "function")
    fail("mard_worker_not_ready");
  if (await claim(approval) !== true) fail("mard_already_claimed");
  let reply, body;
  try {
    reply = await fetchImpl(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(60000),
      headers: {"xi-api-key":apiKey, "Content-Type":"application/json", Accept:"application/json"},
      body: JSON.stringify({text, model_id:MARD_MODEL, language_code:"fa"})
    });
    if (!reply.ok) fail("mard_provider_rejected");
    body = await reply.json();
  } catch {
    fail("mard_provider_unconfirmed_no_retry");
  }
  const audio = body?.audio_base64;
  if (typeof audio !== "string" || audio.length < 64 || audio.length > maxEncodedAudio ||
      audio.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio))
    fail("mard_audio_invalid_no_retry");
  let cues = null;
  try { cues = readMardAlignment(currentLines, body.alignment); } catch { /* preserve paid audio for review */ }
  const state = cues ? "timing_ready" : "timing_review";
  const receipt = {
    state, audioBase64:audio, cues, format:"mp3",
    providerRequestId:reply.headers?.get?.("request-id")?.slice(0,128) || null
  };
  if (await save(approval, receipt) !== true) fail("mard_storage_unconfirmed_no_retry");
  return {state, cueCount:cues?.length ?? 0};
}
