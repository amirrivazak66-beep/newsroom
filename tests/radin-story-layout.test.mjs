import test from 'node:test';
import assert from 'node:assert/strict';
import { STORY, planStory, storyFits } from '../supabase/functions/radin-instagram-production/story-layout.mjs';

test('story has independent dimensions, type and caption signature', () => {
  assert.deepEqual([STORY.width, STORY.height], [1080, 1920]);
  assert.ok(STORY.type.headline >= 72 && STORY.type.chart >= 26);
  assert.match(STORY.signature, /تحریریهٔ پایگاه خبری رادین/u);
});

test('story picks structure by narrative, not subject', () => {
  for (const [narrative, layout] of Object.entries({
    comparison: 'paired-panels', score: 'hero-numbers', guide: 'stacked-steps',
    notice: 'hero-card', trend: 'wide-chart', digest: 'stacked-cards'
  })) assert.equal(planStory({ narrative }).layout, layout);
  assert.throws(() => planStory({ narrative: 'politics' }), /story_layout_invalid/);
});

test('story interval fits thirteen rows and holds dense charts instead of crushing type', () => {
  const { chart } = planStory({ narrative: 'interval', rowCount: 13 });
  assert.equal(chart.rowGap, 52);
  assert.ok(chart.top + chart.rowGap * 13 < 1382);
  assert.throws(() => planStory({ narrative: 'interval', rowCount: 14 }), /story_reflow_required/);
});

test('story safe region catches UI margins and invalid boxes', () => {
  assert.ok(storyFits({ x:44,y:220,width:992,height:1450 }));
  assert.equal(storyFits({ x:44,y:219,width:992,height:1450 }), false);
  assert.equal(storyFits({ x:44,y:1600,width:992,height:90 }), false);
  assert.equal(storyFits({ x:44,y:220,width:NaN,height:100 }), false);
});
