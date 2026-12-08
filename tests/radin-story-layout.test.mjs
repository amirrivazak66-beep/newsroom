import test from 'node:test';
import assert from 'node:assert/strict';
import { STORY, planStory, planStoryIntervalPanels, storyFits } from '../supabase/functions/radin-instagram-production/story-layout.mjs';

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
  assert.ok(storyFits({ x:44,y:200,width:992,height:1500 }));
  assert.equal(storyFits({ x:44,y:199,width:992,height:1500 }), false);
  assert.equal(storyFits({ x:44,y:1611,width:992,height:90 }), false);
  assert.equal(storyFits({ x:44,y:220,width:NaN,height:100 }), false);
});

test('stacked story charts preserve every row and peer panels use one scale', () => {
  const rows = [...Array(8).fill('family'),...Array(5).fill('work')].map((group,i)=>({ group,id:i }));
  const chart={min:0,max:85,ticks:[0,20,40,60,80],rows};
  const specs=[{title:'First',groups:['family']},{title:'Second',groups:['work']}];
  const panels=planStoryIntervalPanels(chart,specs);
  assert.equal(panels.flatMap(p=>p.chart.rows).length,13);
  assert.ok(panels.every(p=>p.chart.ticks===chart.ticks && storyFits(p.rect)));
  assert.equal(panels[0].geometry.width,panels[1].geometry.width);
  assert.ok(panels[0].rect.y+panels[0].rect.height<panels[1].rect.y);
  assert.throws(()=>planStoryIntervalPanels(chart,[specs[0],{title:'Invalid',groups:['family','work']}]),/require_review/);
  assert.throws(()=>planStoryIntervalPanels(chart,[specs[0],{title:'Missing',groups:['friends']}]),/require_review/);
});
