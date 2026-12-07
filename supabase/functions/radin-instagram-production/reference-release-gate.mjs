import {reviewedFanPlan,FAN_REFERENCE_VERSION} from "./reference-fan.mjs";
// A plain photo/text layout is not a successful reproduction of a designed source.
const PLAIN = new Set(["photo", "text"]);
const DESIGNED = new Set(["map", "interval", "chart", "table", "diagram", "designed", "mixed", "timeline", "illustrated-list"]);
const normalized = text => String(text ?? "").normalize("NFKC").replace(/[۰-۹٠-٩]/gu, d => String("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩".indexOf(d) % 10));

function hasStructure(slide) {
  const raw = normalized(slide.text).replace(/\\n/gu, "\n");
  const lines = raw.split(/\r?\n/u);
  const numbers = lines.flatMap(l => {
    const m = l.match(/^\s*(\d{1,2})\s*(?:[.):：،٫-]\s*|\s*$|\s+(?=\p{L}))/u);
    return m ? [Number(m[1])] : [];
  });
  const sequence = numbers.length >= 3 && numbers[0] >= 1 && numbers.at(-1) <= 10 &&
    numbers.every((n, i) => n === numbers[0] + i);
  return sequence || /\b(?:x[- ]axis|y[- ]axis|chart legend|rows and columns)\b|محور افقی|محور عمودی|مقیاس نمودار|راهنمای نمودار|ردیف و ستون/iu.test(raw);
}

export function referenceReleaseDecision(job, reference) {
  const slides = job?.copy?.slides;
  const media = job?.input_snapshot?.media;
  if (!Array.isArray(slides) || !Array.isArray(media) || slides.length !== media.length ||
      slides.length < 1 || slides.length > 10 || slides.some((s, i) => !s || s.index !== i + 1 || s.unreadable !== false)) {
    return { mode: "review", reason: "reference_visual_inventory_incomplete" };
  }
  if(reference?.version===FAN_REFERENCE_VERSION&&typeof reference.svg==="string"&&reference.svg.startsWith("<svg")){
    try { if(reviewedFanPlan(job))return {mode:"reference"}; }
    catch(e){ return {mode:"review",reason:e.message}; }
  }
  // Existing dedicated map route verifies the source key, reviewed data, and renderer.
  // Never apply that single-image proof to a whole album.
  if (slides.length === 1 && reference?.version === "radin-reference-map-v1" &&
      typeof reference.svg === "string" && reference.svg.startsWith("<svg")) return { mode: "reference" };

  const inv=job.copy?.visual_inventory;
  const observed=inv?.version==="radin-visual-intake-v1"&&inv.sourceRevision===job.source_revision&&inv.slides?.length===slides.length&&
    inv.slides.some(x=>x.layout!=="unknown"&&!["freeform","text-hierarchy"].includes(x.layout)&&x.elements?.some(o=>["shape","legend","axis","data-grid","link"].includes(o.role)));
  if (observed || slides.some(s => DESIGNED.has(s.visual_kind) || hasStructure(s)) ||
      job.copy?.reference_visual || job.copy?.posters?.some(p => ["graphic", "table"].includes(p?.graphic?.kind))) {
    return { mode: "review", reason: "reference_visual_rebuild_needs_review" };
  }
  if (slides.some(s => !PLAIN.has(s.visual_kind))) {
    return { mode: "review", reason: "reference_visual_inventory_incomplete" };
  }
  return { mode: "plain" };
}
const HEADING = "پیش‌نویس خبر حفظ شد و چیزی منتشر نشده است.";
export const REFERENCE_REVIEW_MESSAGES = Object.freeze({
  reference_visual_rebuild_needs_review: "ساختار گرافیکی رفرنس هنوز بازسازی نشده؛ قالب عمومی جایگزین نمی‌شود. " + HEADING,
  reference_visual_inventory_incomplete: "نوع گرافیک یک یا چند اسلاید هنوز روشن نیست. " + HEADING,
});
