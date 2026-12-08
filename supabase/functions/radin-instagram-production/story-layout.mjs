export const STORY = Object.freeze({
  width: 1080, height: 1920, safe: Object.freeze({ x: 42, y: 200, right: 1038, bottom: 1700 }),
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


/** Story charts may reflow into meaningful groups but retain a single domain and every row. */
export function planStoryIntervalPanels(chart, sections) {
  if (!Array.isArray(chart?.rows) || !Array.isArray(sections) || sections.length !== 2 ||
      sections.some(s => typeof s?.title !== 'string' || !s.title.trim() || !Array.isArray(s.groups) || !s.groups.length))
    throw Error('story_interval_panels_invalid');
  const panels = sections.map(({ title, groups }) => ({ title, rows: chart.rows.filter(r => groups.includes(r.group)) }));
  if (panels.some(p => p.rows.length < 1 || p.rows.length > 8) ||
      chart.rows.some(r => panels.filter(p => p.rows.includes(r)).length !== 1))
    throw Error('story_interval_panels_require_review');
  let y=533;
  return panels.map(({title,rows})=>{
    const rowGap=45, height=117+rows.length*rowGap;
    const rect={x:44,y,width:992,height};
    if (!storyFits(rect) || y+height>1388) throw Error('story_interval_panels_require_review');
    const panel={title,rect,chart:{...chart, rows},geometry:{x:80,width:601,labelX:869,top:y+99,rowGap}};
    y+=height+23;
    return panel;
  });
}
