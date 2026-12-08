import test from 'node:test';
import assert from 'node:assert/strict';
import {STORY_FONT_WEIGHTS,storyIllustrationPlan,drawIllustratedStory,editorialStoryIcon,deriveIllustratedStoryPlan} from '../supabase/functions/radin-instagram-production/story-editorial-illustrated.mjs';
const fixture={
 titleLines:['روایت روشن','یک نمونهٔ تازه'],tag:'مدیریت مالی',
 sections:[{title:'خرج روزمره',rows:[{id:'a',label:'خرید احساسی'},{id:'b',label:'خرج بیشتر از درآمد'}]},
 {title:'برنامه و پس‌انداز',rows:[{id:'c',label:'پس‌انداز نکردن'},{id:'d',label:'نداشتن برنامهٔ مالی'}]}],
};
const evidence=Array.from('abcd',id=>({id}));
test('story pairs icons to subjects and falls back to a safe neutral mark',()=>{
 assert.equal(editorialStoryIcon('کارت اعتباری'),'card');
 assert.equal(editorialStoryIcon('تیم ورزش'),'sport');
 assert.equal(editorialStoryIcon('روابط اجتماعی'),'people');
 assert.equal(editorialStoryIcon('موضوع نامشخص'),'story');
});
test('all evidence is represented once and unsafe or oversized text is held',()=>{
 assert.equal(storyIllustrationPlan(fixture,evidence).sections.length,2);
 assert.throws(()=>storyIllustrationPlan(fixture,[...evidence,{id:'e'}]),/evidence_mismatch/);
 const copy=structuredClone(fixture);
 copy.sections[1].rows[0].id='a';
 assert.throws(()=>storyIllustrationPlan(copy,evidence),/evidence_mismatch/);
 copy.sections[1].rows[0]={id:'c',label:'ک'.repeat(60)};
 assert.throws(()=>storyIllustrationPlan(copy,evidence),/requires_review/);
});
test('layout keeps real Persian font weights and only rasterizes the official logo',()=>{
 const svg=drawIllustratedStory(storyIllustrationPlan(fixture,evidence),'data:image/png;base64,AAAA');
 assert.match(svg,/width="1080" height="1920"/u);
 assert.deepEqual(STORY_FONT_WEIGHTS,['Medium','Bold','Black']);
 for(const w of [500,700,900])assert.match(svg,new RegExp('font-weight="'+w+'"','u'));
 assert.equal((svg.match(/<image\b/gu)??[]).length,1);
 assert.ok(!/textLength|lengthAdjust|scaleX/u.test(svg));
 assert.match(svg,/data-icon="bag"/u);
});

test('sports output varies the graphical theme and retains every original label',()=>{
 const rows=['آمادگی تیم برای مسابقه','تمرین بازیکنان جوان','مطالعهٔ برنامهٔ مسابقات','مرور زمان تمرین تیم','رقابت بین تیم‌ها','برنامهٔ بازی دوستانه'].map(label=>({label,value:''}));
 const p=deriveIllustratedStoryPlan({headline:'آمادگی تیم برای فصل تازه',kicker:'ورزش',rows});
 assert.equal(p.heroIcon,'sport');
 assert.deepEqual(p.sections.flatMap(s=>s.rows.map(r=>r.label)),rows.map(r=>r.label));
 assert.match(drawIllustratedStory(p,'data:image/png;base64,AAAA'),/#192e39/u);
});
test('numeric pairs never get replaced by generic editorial sections',()=>{
 assert.equal(deriveIllustratedStoryPlan({headline:'جدول امتیاز تیم‌ها',kicker:'ورزش',rows:Array.from({length:5},()=>({label:'تیم اول',value:'۸ امتیاز'}))}),null);
});
