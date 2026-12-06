export const STORY = Object.freeze({
  width: 1080, height: 1920, safe: Object.freeze({ x: 42, y: 220, right: 1038, bottom: 1674 }),
  type: Object.freeze({ headline: 78, label: 27, body: 32, chart: 27, axis: 26, credit: 30 }),
  signature: 'تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین',
});
const layouts = {
  interval: 'wide-chart', comparison: 'paired-panels', trend: 'wide-chart',
  score: 'hero-numbers', guide: 'stacked-steps', notice: 'hero-card', digest: 'stacked-cards',
};
export function planStory({ narrative, rowCount = 0 }) {
  if (!Object.hasOwn(layouts, narrative) || !Number.isInteger(rowCount) || rowCount < 0) throw Error('story_layout_invalid');
  if (narrative === 'interval' && (rowCount < 1 || rowCount > 13)) throw Error('story_reflow_required');
  return {
    layout: layouts[narrative],
    chart: narrative === 'interval' ? {
      x: 79, width: 605, labelX: 874, top: 691, rowGap: Math.min(59, Math.floor(677 / rowCount)),
    } : undefined,
  };
}
export function storyFits(box) {
  const { x, y, right, bottom } = STORY.safe;
  return !!box && [box.x,box.y,box.width,box.height].every(Number.isFinite) &&
    box.width > 0 && box.height > 0 && box.x >= x && box.y >= y &&
    box.x + box.width <= right && box.y + box.height <= bottom;
}
