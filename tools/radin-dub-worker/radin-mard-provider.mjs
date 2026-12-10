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

// Server-only preview for a Voice Design voice owned by the test workspace.
// Never accept config or quota evidence from message text or callback data.
export async function synthesizeApprovedFreeVoice({
  config, apiKey, approval, lines, claim, save, fetchImpl=globalThis.fetch
}) {
  if(config?.enabled!==true)fail("free_voice_disabled");
  const voice=config.voiceId;
  if(config.mode!=="private_free_pilot"||typeof voice!=="string"||
     !/^[A-Za-z0-9]{12,32}$/u.test(voice)||voice===MARD_VOICE_ID||
     !Number.isSafeInteger(config.maxCharacters)||config.maxCharacters<1||config.maxCharacters>1000)
    fail("free_voice_config_invalid");
  if(typeof apiKey!=="string"||!apiKey.trim())fail("free_voice_secret_missing");
  const own=[...getLines(lines)], text=own.join("\n"), characters=Array.from(text).length;
  if(approval?.state!=="queued"||approval.private!==true||approval.voice!==voice||
     approval.model!==MARD_MODEL||approval.approvedText!==text||
     approval.kind!=="free_preview"||approval.maxToman!==0||
     !Number.isSafeInteger(approval.approvedCharacters)||approval.approvedCharacters<characters||
     characters>config.maxCharacters)
    fail("free_voice_approval_invalid");
  if(typeof claim!=="function"||typeof save!=="function"||typeof fetchImpl!=="function")
    fail("free_voice_worker_not_ready");
  // The caller's job lock prevents duplicate work; provider quota is verified below.
  if(await claim(approval,{characters})!==true)fail("free_voice_claim_denied");
  // Fail closed before TTS if this key is not on the free tier, has no remaining
  // included quota, or can incur usage-based overages. The provider-side quota
  // check below is a second guard; the local approval alone is not quota evidence.
  let subscription;
  try{
    const response=await fetchImpl("https://api.elevenlabs.io/v1/user/subscription",{
      method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),
      headers:{"xi-api-key":apiKey,Accept:"application/json"}
    });
    if(!response?.ok)fail(response?.status===402?"free_voice_plan_or_quota_blocked":
      Number.isInteger(response?.status)&&response.status>=400&&response.status<=599?
        "free_voice_quota_http_"+response.status:"free_voice_quota_unconfirmed");
    subscription=await response.json();
  }catch(error){
    if(error instanceof Error&&/^free_voice_(?:plan_or_quota_blocked|quota_unconfirmed|quota_http_[45]\d\d)$/u.test(error.message))throw error;
    fail("free_voice_quota_unconfirmed");
  }
  const used=subscription?.character_count,limit=subscription?.character_limit;
  const overageValue=subscription?.current_overage?.amount,overage=Number(overageValue);
  if(subscription?.tier!=="free"||!Number.isSafeInteger(used)||!Number.isSafeInteger(limit)||
     limit-used<characters||subscription?.max_credit_limit_extension!==0||
     overageValue===null||overageValue===undefined||!Number.isFinite(overage)||overage!==0)
    fail("free_voice_plan_or_quota_blocked");
  let reply, body;
  try{
    reply=await fetchImpl("https://api.elevenlabs.io/v1/text-to-speech/"+voice+"/with-timestamps?output_format=mp3_44100_128",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(60000),
      headers:{"xi-api-key":apiKey,"Content-Type":"application/json",Accept:"application/json"},
      body:JSON.stringify({text,model_id:MARD_MODEL,language_code:"fa"})
    });
  }catch{fail("free_voice_provider_unconfirmed_no_retry");}
  if(reply?.status===402)fail("free_voice_plan_or_quota_blocked");
  if(!reply?.ok)fail("free_voice_provider_rejected_no_retry");
  try{body=await reply.json();}catch{fail("free_voice_reply_invalid_no_retry");}
  const audio=body?.audio_base64;
  if(typeof audio!=="string"||audio.length<64||audio.length>maxEncodedAudio||
     audio.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(audio))
    fail("free_voice_audio_invalid_no_retry");
  let cues=null;
  try{cues=readMardAlignment(own,body.alignment);}catch{/* keep generated audio for manual timing review */}
  const state=cues?"timing_ready":"timing_review";
  if(await save(approval,{state,format:"mp3",audioBase64:audio,cues,voice,characters,
    providerRequestId:reply.headers?.get?.("request-id")?.slice(0,128)||null})!==true)
    fail("free_voice_storage_unconfirmed_no_retry");
  return {state,cueCount:cues?.length??0};
}
