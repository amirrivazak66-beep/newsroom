import shutil, subprocess, tempfile, unittest
from pathlib import Path
from studio_long_media import cut,join

class LongFixture(unittest.TestCase):
    def test_splits_and_joins_a_real_mp4_above_one_minute(self):
        if not shutil.which("ffmpeg"):
            self.skipTest("ffmpeg missing")
        with tempfile.TemporaryDirectory() as root:
            d=Path(root)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=15:duration=75",
                            "-c:v","libx264","-preset","ultrafast","source.mp4"],cwd=d,check=True)
            for i,(a,b) in enumerate([(0,37000),(37000,75000)]):
                cut(d/"source.mp4",d/f"rendered-{i:04d}.mp4",a,b)
            output=join(d,2,75000)
            self.assertTrue(output.is_file())
            with self.assertRaises(ValueError):
                cut(d/"source.mp4",d/"bad.mp4",0,50000)
