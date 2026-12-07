import tempfile
import unittest
from pathlib import Path
from timeline_editorial import render, NAVY, PAPER

ROOT = Path(__file__).parent
LOGO = ROOT / 'brand-reference-logo.png'
EXAMPLE = dict(title='مسیر پیشرفت', subtitle='سه گامِ پیشنهادی', topic='راهنما',
               key='عامل کلیدی از نگاه منبع: استمرار', stage_prefix='مرحله',
               legend='ارتفاع ستون‌ها فقط ترتیب مراحل را نشان می‌دهد.', source='@example',
               stages=[dict(number=i, body='گام پیشنهادی', icon=k)
                       for i,k in enumerate(('save','grow','habit'), 1)])

class TimelineRender(unittest.TestCase):
    def test_sizes_and_right_to_left_increasing_steps(self):
        for height, baseline in ((1350,1081),(1920,1460)):
            im=render(EXAMPLE, LOGO, height)
            self.assertEqual(im.size, (1080,height))
            self.assertEqual(im.getpixel((0,0)), (252,241,228))
            for x in (233, 540, 847):
                self.assertEqual(im.getpixel((x,baseline-32)), (20,37,61))
            self.assertEqual(im.getpixel((233,baseline-360)), (20,37,61))
            self.assertNotEqual(im.getpixel((847,baseline-360)), (20,37,61))

    def test_invalid_order_rejected_not_silently_sorted(self):
        with self.assertRaisesRegex(ValueError,'stage order'):
            render({**EXAMPLE, 'stages': EXAMPLE['stages'][::-1]},LOGO,1350)

    def test_logo_is_locked(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'bad.png'
            path.write_bytes(b'wrong version')
            with self.assertRaisesRegex(ValueError,'approved logo'):
                render(EXAMPLE,path,1350)

if __name__ == '__main__':
    unittest.main()
