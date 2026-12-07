import os
import unittest
from PIL import Image, features
from radin_template import Entry,render,reference_logo

@unittest.skipUnless(features.check('raqm') and os.path.exists('/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf'),'persian fonts and shaping required')
class RenderTest(unittest.TestCase):
    def setUp(self):
        self.font='/usr/share/fonts/truetype/noto'
        self.logo=Image.new('RGBA',(120,120),(30,70,100,255))
        self.illustration=Image.new('RGBA',(150,200),(35,90,35,255))
    def out(self,entries, aspect='9:16',**opts):
        p=dict(headline_parts=['چند نکته','برای مرور خبر'],tag='موضوع',topic='economy',aspect=aspect,font_dir=self.font)
        return render(entries,**(p|opts))
    def test_text_only_one_six_and_ten_both_outputs(self):
        for aspect,size in [('4:5',(1080,1350)),('9:16',(1080,1920))]:
            for n in (1,6,10):
                self.assertEqual(self.out([Entry('موضوع','یک توضیح کوتاه')]*n,aspect).size,size)
    def test_visual_both_outputs(self):
        for aspect,size in [('4:5',(1080,1350)),('9:16',(1080,1920))]:
            self.assertEqual(self.out([Entry('موضوع','یک توضیح کوتاه',self.illustration)]*6,aspect,input_mode='visual').size,size)
    def test_no_silent_fallback_for_visual(self):
        with self.assertRaisesRegex(ValueError,'reference_art_missing'):self.out([Entry('موضوع','یک توضیح کوتاه')],input_mode='visual')
    def test_rejects_more_than_ten(self):
        with self.assertRaisesRegex(ValueError,'invalid_content'):self.out([Entry('موضوع','یک توضیح کوتاه')]*11)
    def test_exact_brand_panel_colors_and_identity(self):
        story=self.out([Entry('موضوع','یک توضیح کوتاه')],topic='nutrition')
        self.assertEqual(story.getpixel((0,0)),(252,241,228))
        self.assertEqual(story.getpixel((36,700)),(253,247,238))
        self.assertEqual(story.getpixel((930,220)),(20,37,61))
        self.assertEqual(reference_logo().size,(192,145))
    def test_change_theme_not_geometry(self):
        a,b=[self.out([Entry('موضوع','یک توضیح کوتاه')],topic=k) for k in ('culture','sport')]
        self.assertEqual(a.size,b.size)
        self.assertNotEqual(a.getpixel((1,1)),b.getpixel((1,1)))
    def test_overflow_is_not_truncated(self):
        with self.assertRaisesRegex(ValueError,'text_needs_review'):
            self.out([Entry('خبر','گزارش مفصل '*19,self.illustration)]*10,'4:5',input_mode='visual')
    def test_note_requires_valid_reference(self):
        with self.assertRaisesRegex(ValueError,'reference_required'):self.out([Entry('خبر','توضیح')],note='یادداشت')
        with self.assertRaisesRegex(ValueError,'invalid_source'):self.out([Entry('خبر','توضیح')],source='not-a-handle')
if __name__=='__main__':unittest.main()
