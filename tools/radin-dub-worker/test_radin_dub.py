from array import array
import math
from pathlib import Path
import tempfile
import unittest
from radin_score import MAX_VIDEO_SECONDS, RATE, score, write
from render_dub import call, prepare_timeline, render, track_hash, video_meta, video_packet_timing


class DubTests(unittest.TestCase):
    def test_science_and_sport_scores_differ_and_are_reproducible(self):
        a,b=score("science",2,123),score("sports",2,123)
        self.assertEqual(len(a),RATE*2)
        self.assertEqual(a,score("science",2,123))
        self.assertNotEqual(a,b)
        self.assertLess(max(abs(n) for n in a),32767)

    def test_sensitive_topic_music_is_silent(self):
        self.assertEqual(max(score("sensitive",1)),0)
        self.assertEqual(len(score("sensitive", MAX_VIDEO_SECONDS)), round(RATE * MAX_VIDEO_SECONDS))

    def test_long_narration_is_not_accelerated_or_truncated(self):
        with self.assertRaisesRegex(ValueError,"voice_needs_shorter_script"):
            prepare_timeline(array("h",[1000])*(RATE*3),2)

    def test_long_padding_requires_explicit_timing(self):
        with self.assertRaisesRegex(ValueError,"review_timeline_required"):
            prepare_timeline(array("h",[1000])*RATE,4)

    def test_timing_inserts_silence_without_changing_samples(self):
        voice=array("h",[400])*RATE+array("h",[800])*RATE
        a=[dict(start=0,end=1,at=0),dict(start=1,end=2,at=3)]
        mixed=prepare_timeline(voice,4,a)
        self.assertEqual(mixed[:RATE],voice[:RATE])
        self.assertTrue(all(x==0 for x in mixed[RATE:RATE*3]))
        self.assertEqual(mixed[RATE*3:],voice[RATE:])

    def test_overlapping_or_missing_input_is_blocked(self):
        voice=array("h",[1000])*(RATE*2)
        for a in ([dict(start=0,end=1,at=0),dict(start=1,end=2,at=.7)],
                  [dict(start=0,end=1,at=0)]):
            with self.assertRaisesRegex(ValueError,"timeline_would_discard_or_overlap_speech"):
                prepare_timeline(voice,4,a)

    def test_no_padding_through_a_spoken_word(self):
        voice=array("h",[4300])*(RATE*2)
        a=[dict(start=0,end=1,at=0),dict(start=1,end=2,at=2)]
        with self.assertRaisesRegex(ValueError,"timeline_cut_not_quiet"):
            prepare_timeline(voice,4,a)

    def test_music_is_audible_in_gaps_and_absent_in_sensitive_items(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=Path(tmp);src=d/"clip.mp4";voice=d/"voice.wav";out=d/"out.mp4";quiet=d/"quiet.mp4"
            call("ffmpeg","-v","error","-f","lavfi","-i","testsrc2=s=120x216:r=25:d=3",
                 "-c:v","libx264","-pix_fmt","yuv420p",str(src))
            write(voice,array("h",(round(4000*math.sin(2*math.pi*i*190/RATE)) for i in range(RATE))))
            render(src,voice,out,topic="science")
            render(src,voice,quiet,topic="sensitive")
            def gap_rms(loc):
                a=array("h",call("ffmpeg","-v","error","-ss","1.5","-t","0.7","-i",str(loc),
                    "-map","0:a:0","-ar",str(RATE),"-ac","1","-f","s16le","-"))
                return math.sqrt(sum(x*x for x in a)/len(a))/32768
            self.assertGreater(gap_rms(out),.025)
            self.assertLess(gap_rms(out),.14)
            self.assertLess(gap_rms(quiet),.005)

    def test_ffmpeg_output_keeps_identical_video_packets_and_geometry(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=Path(tmp);src=d/"clip.mp4";voice=d/"voice.wav";out=d/"out.mp4"
            call("ffmpeg","-v","error","-f","lavfi","-i","testsrc2=s=180x320:r=25:d=3",
                 "-c:v","libx264","-pix_fmt","yuv420p",str(src))
            write(voice,array("h",(round(4000*math.sin(2*math.pi*i*190/RATE)) for i in range(RATE*2))))
            receipt=render(src,voice,out,topic="science")
            self.assertEqual(track_hash(src),track_hash(out))
            self.assertEqual(video_packet_timing(src),video_packet_timing(out))
            self.assertEqual(video_meta(src)[0],video_meta(out)[0])
            self.assertAlmostEqual(receipt["seconds"],3,places=1)
            with self.assertRaisesRegex(ValueError,"invalid_output_path"):
                render(src,voice,out,topic="science")

    def test_short_clip_with_music_keeps_nonzero_video_start(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            source = directory / "clip.mp4"
            voice = directory / "voice.wav"
            output = directory / "dub.mp4"
            call("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=120x216:r=25:d=0.8",
                 "-vf", "setpts=PTS+0.08/TB", "-c:v", "libx264", str(source))
            write(voice, array("h", (round(4000 * math.sin(math.tau * i * 190 / RATE))
                                     for i in range(round(RATE * .7)))))
            timing = video_packet_timing(source)
            self.assertGreater(int(timing.split(b",", 1)[0]), 0)
            render(source, voice, output, topic="science")
            self.assertEqual(timing, video_packet_timing(output))


if __name__=="__main__":
    unittest.main()
