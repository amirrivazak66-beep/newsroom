// Exact accounting once the provider confirms the account-specific server tariff.
// This module cannot generate speech, claim a job, or reserve funds.
const MODEL_CHARACTER_LIMIT = 5000;
const MAX_TARIFF_AGE_MS = 15 * 60 * 1000;

function charactersOf(lines) {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 6) {
    throw new Error("narration_invalid_lines");
  }
  let n = 0;
  for (const text of lines) {
    if (typeof text !== "string" || !text.trim() ||
        text.length > MODEL_CHARACTER_LIMIT * 2) {
      throw new Error("narration_invalid_lines");
    }
    // Count the exact input: all delivery tags and punctuation are billable.
    for (const _ of text) n++;
  }
  if (n < 5 || n > MODEL_CHARACTER_LIMIT) {
    throw new Error("narration_invalid_character_count");
  }
  return n;
}

function quoteHoosha({lines,model,voice,serverTariff,accountRate,now}) {
  const validPositive = n => Number.isSafeInteger(n) && n > 0;
  if (!Number.isSafeInteger(now) || now < 0 ||
      !serverTariff || serverTariff.verification !== "server_account" ||
      !/^[a-z0-9._-]{1,70}$/i.test(serverTariff.version ?? "") ||
      typeof model !== "string" || serverTariff.model !== model ||
      typeof voice !== "string" || !voice ||
      !Array.isArray(serverTariff.voices) || !serverTariff.voices.includes(voice) ||
      !validPositive(serverTariff.perThousand) || serverTariff.perThousand > 10000 ||
      !Number.isSafeInteger(serverTariff.validUntil) || serverTariff.validUntil <= now ||
      !validPositive(accountRate?.paidToman) || !validPositive(accountRate?.credits)) {
    throw new Error("narration_verified_tariff_required");
  }
  const characters = charactersOf(lines);
  const maxCredits = Math.ceil(characters * serverTariff.perThousand / 1000);
  const denom = BigInt(accountRate.credits);
  const exactToman = (BigInt(maxCredits) * BigInt(accountRate.paidToman) + denom - 1n) / denom;
  if (exactToman > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("narration_toman_out_of_range");
  }
  return Object.freeze({characters,model,voice,maxCredits,maxToman:Number(exactToman),
    tariffVersion:serverTariff.version,expiresAt:Math.min(now+MAX_TARIFF_AGE_MS,serverTariff.validUntil)});
}

export {quoteHoosha};
