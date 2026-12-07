import math
import unittest
from render import plan


class RenderPlanTests(unittest.TestCase):
    def test_short_voice_preserves_video_at_original_speed(self):
        self.assertEqual(plan(40, 35), (40, 1))

    def test_longer_voice_retains_its_rate(self):
        output, factor = plan(40, 56.11)
        self.assertAlmostEqual(output, 56.26)
        self.assertAlmostEqual(factor, 56.26 / 40)

    def test_too_long_is_sent_for_script_review(self):
        for v, a in [(40, 61), (179, 180)]:
            with self.assertRaisesRegex(ValueError, "review_script_length"):
                plan(v, a)

    def test_invalid_is_rejected(self):
        for d in (0, -1, math.nan, math.inf, 181):
            with self.assertRaisesRegex(ValueError, "invalid_duration"):
                plan(40, d)
