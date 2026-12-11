import io, json, math, shutil, struct, subprocess, tempfile, unittest
from pathlib import Path
import studio_words as s

class StudioWords(unittest.TestCase):
    def config(self):
        return {"topic":"science","groups":[[["این",0,200],["آزمایش",200,580],["است",600,900]]]}

    def test_text_safety(self):
        for token in ("{\\p1}","متن\u202e","دو واژه","a\n"):
            p=self.config()
            p["groups"][0][0][0]=token
            with self.assertRaises(ValueError):s.validate(p)

    def test_timing_and_gold_line(self):
        p=self.config()
        self.assertIn(s.RULE,s.captions(p,1.8))
        self.assertIn(r"{\1c&H0038CFFF&}",s.captions(p,1.8))
        p["groups"][0][1][1]=160
        with self.assertRaises(ValueError):s.validate(p)

    def test_speech_windows_reject_overlap_and_long_cues_without_slowing_voice(self):
        meta={"topic":"science","groups":[[["آزمایش",200,500]]],
              "speech":[[0,800,200,1000],[850,1300,1200,1700]]}
        s.validate(meta)
        graph,timeline=s.narration_audio_filter(meta,1.5,2.)
        self.assertIn("atrim=start=0.000:end=0.800",graph)
        self.assertIn("anullsrc",graph)
        self.assertEqual(timeline,[(0,800,200,800),(850,1300,1200,450)])
        self.assertEqual(s.narration_tempo(1.5,2.),1.)
        with self.assertRaisesRegex(ValueError,"does not fit"):
            s.narration_audio_filter({**meta,"speech":[[0,1900,200,1000]]},2.2,2.)
        with self.assertRaisesRegex(ValueError,"speech timing"):
            s.validate({**meta,"speech":[[0,800,1200,900]]})

    def test_longer_narration_does_not_change_source_duration_rate_or_geometry(self):
        if not shutil.which("ffmpeg"):self.skipTest("ffmpeg absent")
        with tempfile.TemporaryDirectory() as root:
            d=Path(root)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=360x640:duration=2:rate=25","-c:v","libx264","-threads","1","video.mp4"],cwd=d,check=True)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=190:duration=2.6","voice.mp3"],cwd=d,check=True)
            meta={"topic":"sports","groups":[[["آزمایش",0,400],["آخر",450,740]]],
                  "speech":[[1800,2540,0,740]]}
            s.render(d,meta)
            prob=lambda name:json.loads(subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=width,height,r_frame_rate,nb_frames,duration","-of","json",name],cwd=d))["streams"][0]
            self.assertEqual(prob("output.mp4"),prob("video.mp4"))
            self.assertNotIn("0:00:02.54",(d/"captions.ass").read_text())

    def test_logo_is_suppressed_only_when_it_would_cover_foreground(self):
        if not shutil.which("ffmpeg"):self.skipTest("ffmpeg absent")
        with tempfile.TemporaryDirectory() as root:
            d=Path(root)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=size=360x640:duration=2:rate=25,drawbox=x=270:y=18:w=79:h=45:color=red:t=fill:enable='between(t,0.8,1.2)'","-c:v","libx264","-threads","1","video.mp4"],cwd=d,check=True)
            logo=Path(s.__file__).with_name("radin-studio-watermark.png")
            self.assertEqual(s.corner_geometry(720,1280),(174,158,12,8))
            geometry=s.corner_geometry(360,640)
            intervals=s.corner_protection(d,logo,360,640,geometry)
            self.assertEqual(intervals,[(18,32)])
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=190:duration=1.5","voice.mp3"],cwd=d,check=True)
            s.render(d,self.config())
            def crop(path,t,w,h,x,y):
                return subprocess.check_output(["ffmpeg","-v","error","-ss",str(t),"-i",path,"-frames:v","1","-vf",f"crop={w}:{h}:{x}:{y}","-pix_fmt","rgb24","-f","rawvideo","-"],cwd=d)
            def difference(t):
                before=crop("video.mp4",t,90,80,264,4);after=crop("output.mp4",t,90,80,264,4)
                return sum(abs(a-b)>48 for a,b in zip(before,after))
            self.assertGreater(difference(.3),500)
            self.assertLess(difference(1.0),100)

    def test_packet_and_render_to_mp4(self):
        if not shutil.which("ffmpeg"):self.skipTest("ffmpeg absent")
        with tempfile.TemporaryDirectory() as root:
            d=Path(root)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=size=360x640:duration=2:rate=30","-f","lavfi","-i","sine=frequency=330:duration=2","-c:v","libx264","-threads","1","-c:a","aac","input.mp4"],cwd=d,check=True)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=220:duration=1.5","input.mp3"],cwd=d,check=True)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=700:duration=2","-ac","2","-ar","44100","-c:a","pcm_s16le","original-bed.wav"],cwd=d,check=True)
            config={"topic":"science","groups":[[["صدای",200,450],["فارسی",460,800]],[["همراه",1200,1450],["موسیقی",1460,1700]]],
                    "speech":[[0,800,200,1000],[800,1300,1200,1700]]}
            m=json.dumps(config).encode(); a=(d/"input.mp3").read_bytes()
            p=struct.pack(">II",len(m),len(a))+m+a+(d/"input.mp4").read_bytes()
            with self.assertRaises(ValueError):s.receive(io.BytesIO(p[:-1]),len(p),d)
            meta=s.receive(io.BytesIO(p),len(p),d)
            self.assertTrue(s.render(d,meta,original_bed_file=d/"original-bed.wav").is_file())
            frame=subprocess.check_output(["ffmpeg","-v","error","-i","output.mp4","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"],cwd=d)
            def bright(x,y):
                return max(frame[(y*360+x)*3:(y*360+x)*3+3])>60
            self.assertGreater(sum(bright(x,y) for y in range(4,86) for x in range(268,354)),500)
            self.assertFalse(any(bright(x,y) for y in range(4,86) for x in range(0,200)))

            self.assertAlmostEqual(float(s.probe(d,"output.mp4","mov")["format"]["duration"]),2.,places=1)
            raw=subprocess.check_output(["ffmpeg","-v","error","-ss","0.4","-t","0.15","-i","output.mp4","-vn","-ac","1","-ar","48000","-f","s16le","-"],cwd=d)
            samples=struct.unpack("<"+"h"*(len(raw)//2),raw)
            def amplitude(freq):
                return 2/len(samples)*sum(value*math.cos(2*math.pi*freq*i/48000) for i,value in enumerate(samples))
            self.assertGreater(abs(amplitude(220)),100)
            self.assertGreater(abs(amplitude(700)),100)
            self.assertLess(abs(amplitude(330)),100)
