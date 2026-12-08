import shutil
import struct
import subprocess
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from pilot_web import Handler
from subtitle_pilot import clean_srt

SRT = "1\n00:00:00,200 --> 00:00:01,600\nاین زیرنویس فارسی است\n".encode()

class SubtitlePilotTest(unittest.TestCase):
    def test_srt_validation(self):
        self.assertEqual(clean_srt(SRT)[1], 1600)
        for bad in (SRT.replace(b"1600", b"xx")+b"\n4\nbad\na", b"<b>fail", SRT+b"{\\x}"):
            with self.assertRaises(ValueError):
                clean_srt(bad)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg needed")
    def test_private_mp4(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        server.render_token = "test-key-not-for-production-1234567"
        url = f"http://127.0.0.1:{server.server_port}/v1/subtitles"
        with tempfile.TemporaryDirectory() as tmp:
            inp, out = Path(tmp)/"source.mp4", Path(tmp)/"result.mp4"
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=c=navy:s=240x426:r=25",
                            "-f","lavfi","-i","sine=frequency=440","-t","2","-c:v","libx264",
                            "-c:a","aac",str(inp)], check=True)
            data = struct.pack(">I", len(SRT)) + SRT + inp.read_bytes()
            headers = {"Content-Type":"application/octet-stream"}
            with self.assertRaises(HTTPError) as rejected:
                urlopen(Request(url, data=data, headers=headers), timeout=10)
            self.assertEqual(rejected.exception.code, 401)
            headers["Authorization"] = "Bearer " + server.render_token
            with urlopen(Request(url,data=data,headers=headers),timeout=15) as result:
                self.assertEqual(result.status, 200)
                self.assertEqual(result.headers["Content-Type"], "video/mp4")
                out.write_bytes(result.read())
            probe = subprocess.check_output(["ffprobe","-v","error","-show_entries",
                                              "stream=codec_type,width,height","-of","csv=p=0",str(out)]).decode()
            self.assertIn("video,240,426", probe)
            self.assertIn("audio", probe)
            def frame(path):
                return subprocess.check_output(["ffmpeg","-v","error","-ss","0.8","-i",str(path),
                                                "-frames:v","1","-c:v","rawvideo","-f","rawvideo","-pix_fmt","gray","-"])
            base, burned = frame(inp), frame(out)
            self.assertEqual(len(base), len(burned))
            self.assertGreater(sum(abs(a-b)>80 for a,b in zip(base,burned)), 30)

if __name__ == "__main__":
    unittest.main()
