import io, struct, tempfile, subprocess, unittest
from pathlib import Path
import studio_subtitle_preview as preview
import studio_words

SRT=("1\n00:00:00,100 --> 00:00:00,900\nعدد ۲.۵ را ببینید.\n\n"
     "2\n00:00:01,000 --> 00:00:01,800\nاین زیرنویس فارسی است.\n").encode()
class GoldPreview(unittest.TestCase):
 def test_timing_and_same_preset(self):
  meta=preview.timed_groups(SRT, 2)
  words=[w for group in meta["groups"] for w in group]
  self.assertEqual((words[0][1],words[-1][2]),(100,1800))
  self.assertIn("۲.۵",[w[0] for w in words]);self.assertNotIn("است.",[w[0] for w in words])
  ass=studio_words.captions(meta,2,preview=True)
  self.assertIn(studio_words.RULE,ass);self.assertIn("Style: Studio,Noto Sans Arabic,112",ass)
 def test_timing_past_minute_and_untrusted_markup(self):
  late=SRT.replace(b"00:00:00,",b"00:01:00,").replace(b"00:00:01,",b"00:01:01,")
  self.assertEqual(preview.timed_groups(late,62)["groups"][0][0][1],60100)
  with self.assertRaises(ValueError):preview.timed_groups(SRT.replace(b"2.5","{x}".encode()).replace("عدد".encode(),b"{x}"),2)
 def test_mp4_and_audio_bitstream(self):
  with tempfile.TemporaryDirectory() as t:
   d=Path(t)
   subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=blue:s=360x640:r=24","-f","lavfi","-i","sine=frequency=340","-t","2","-c:v","libx264","-c:a","aac","source.mp4"],cwd=d,check=True)
   source=(d/"source.mp4").read_bytes()
   packet=struct.pack(">I",len(SRT))+SRT+source
   end=preview.receive(io.BytesIO(packet),len(packet),d)
   out=preview.render(d,end)
   def digest(p):
    return subprocess.check_output(["ffmpeg","-v","error","-i",p,"-map","0:a:0","-c","copy","-f","hash","-"],cwd=d)
   self.assertEqual(digest("source.mp4"),digest(out.name))
if __name__=="__main__": unittest.main()
