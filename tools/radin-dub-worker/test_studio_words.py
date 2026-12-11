import io, json, shutil, struct, subprocess, tempfile, unittest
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

    def test_narration_keeps_voice_pace_and_follows_source_dialogue_windows(self):
        if not shutil.which("ffmpeg"):self.skipTest("ffmpeg absent")
        with tempfile.TemporaryDirectory() as root:
            d=Path(root)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=360x640:duration=2:rate=25","-c:v","libx264","-threads","1","video.mp4"],cwd=d,check=True)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=1000:duration=1.5","-c:a","libmp3lame","voice.mp3"],cwd=d,check=True)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=220:duration=2","-ac","2","-ar","44100","-c:a","pcm_s16le","original-bed.wav"],cwd=d,check=True)
            meta={"topic":"sports","groups":[[["گفتار",250,650]],[["ادامه",1150,1550]]],
                  "speech":[[0,500,200,850],[800,1300,1100,1900]]}
            self.assertEqual(s.narration_tempo(.9,2.),1.)
            graph,timeline=s.narration_audio_filter(meta,1.5,2.)
            self.assertEqual(timeline,[(0,500,200,500),(800,1300,1100,500)])
            self.assertNotIn("atempo",graph)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","anullsrc=r=44100:cl=mono:d=2",
                "-f","lavfi","-i","sine=frequency=1000:duration=1.5","-filter_complex",graph+";[voice_timeline]apad=whole_dur=2[out]",
                "-map","[out]","-t","2","-ar","8000","-ac","1","-f","s16le","voice-timeline.raw"],cwd=d,check=True)
            raw=(d/"voice-timeline.raw").read_bytes()
            def rms(start,end):
                samples=struct.unpack("<"+"h"*(len(raw)//2),raw)
                chunk=samples[round(start*8000):round(end*8000)]
                return (sum(value*value for value in chunk)/len(chunk))**.5
            self.assertLess(rms(.05,.15),50)
            self.assertGreater(rms(.30,.40),500)
            self.assertLess(rms(.80,.95),50)
            self.assertGreater(rms(1.20,1.30),500)
            self.assertLess(rms(1.75,1.85),50)
            s.render(d,meta,original_bed_file=d/"original-bed.wav")
            subprocess.run(["ffmpeg","-v","error","-i","output.mp4","-vn","-ac","1","-ar","8000","-f","s16le","rendered-audio.raw"],cwd=d,check=True)
            rendered=struct.unpack("<"+"h"*((d/"rendered-audio.raw").stat().st_size//2),(d/"rendered-audio.raw").read_bytes())
            music_gap=rendered[round(.9*8000):round(1.0*8000)]
            self.assertGreater((sum(value*value for value in music_gap)/len(music_gap))**.5,300)
            captions=(d/"captions.ass").read_text()
            self.assertIn(s.stamp(250),captions)
            self.assertIn(s.stamp(1150),captions)
            self.assertAlmostEqual(float(s.probe(d,"output.mp4","mov")["format"]["duration"]),2.,places=1)

    def test_longer_narration_does_not_change_source_duration_rate_or_geometry(self):
        if not shutil.which("ffmpeg"):self.skipTest("ffmpeg absent")
        with tempfile.TemporaryDirectory() as root:
            d=Path(root)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=360x640:duration=2:rate=25","-c:v","libx264","-threads","1","video.mp4"],cwd=d,check=True)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=190:duration=2.6","voice.mp3"],cwd=d,check=True)
            meta={"topic":"sports","groups":[[["آزمایش",0,200],["آخر",1500,1900]]],
                  "speech":[[1800,2200,0,700],[2200,2540,1500,2000]]}
            s.render(d,meta)
            prob=lambda name:json.loads(subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=width,height,r_frame_rate,nb_frames,duration","-of","json",name],cwd=d))["streams"][0]
            self.assertEqual(prob("output.mp4"),prob("video.mp4"))
            self.assertIn("0:00:01.90",(d/"captions.ass").read_text())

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
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=size=360x640:duration=2:rate=30","-an","-c:v","libx264","input.mp4"],cwd=d,check=True)
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=frequency=190:duration=1.5","input.mp3"],cwd=d,check=True)
            m=json.dumps(self.config()).encode(); a=(d/"input.mp3").read_bytes()
            p=struct.pack(">II",len(m),len(a))+m+a+(d/"input.mp4").read_bytes()
            with self.assertRaises(ValueError):s.receive(io.BytesIO(p[:-1]),len(p),d)
            meta=s.receive(io.BytesIO(p),len(p),d)
            self.assertTrue(s.render(d,meta).is_file())
            frame=subprocess.check_output(["ffmpeg","-v","error","-i","output.mp4","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-"],cwd=d)
            def bright(x,y):
                return max(frame[(y*360+x)*3:(y*360+x)*3+3])>60
            self.assertGreater(sum(bright(x,y) for y in range(4,86) for x in range(268,354)),500)
            self.assertFalse(any(bright(x,y) for y in range(4,86) for x in range(0,200)))

            self.assertAlmostEqual(float(s.probe(d,"output.mp4","mov")["format"]["duration"]),2.,places=1)
