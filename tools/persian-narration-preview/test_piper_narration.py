import unittest
from piper_narration import approved_text, preview_frame_extension


class NarrationTests(unittest.TestCase):
    def test_keeps_persian_script_exact(self):
        self.assertEqual(approved_text(" این یک نمونه است.\r\n دو و نیم درصد. "), "این یک نمونه است.\n دو و نیم درصد.")

    def test_rejects_empty_non_farsi_and_oversize(self):
        for text in ("", "Hello", "سلام " * 900):
            with self.assertRaisesRegex(ValueError, "invalid_persian_text"):
                approved_text(text)

    def test_natural_pace_and_short_hold(self):
        self.assertEqual(preview_frame_extension(20, 15), 0)
        self.assertAlmostEqual(preview_frame_extension(20, 22), 2.2)

    def test_long_overrun_never_speeds_or_cuts_voice(self):
        with self.assertRaisesRegex(ValueError, "needs_shorter_approved_script"):
            preview_frame_extension(20, 28)
        with self.assertRaisesRegex(ValueError, "needs_shorter_approved_script"):
            preview_frame_extension(179, 180)

    def test_bad_duration(self):
        for invalid in (0, -1, float("nan"), 181):
            with self.assertRaisesRegex(ValueError, "invalid_duration"):
                preview_frame_extension(30, invalid)


if __name__ == "__main__":
    unittest.main()
