import os
import subprocess
import tempfile
import unittest
from pathlib import Path
import cv2
import numpy as np
from logo_gate import inspect_frame, scan


class LogoGateTests(unittest.TestCase):
    def frame(self, pos=(35, 91), size=46, kind="mark"):
        frame=np.full((256,256,3),34,np.uint8)
        x,y=pos
        if kind in {"mark","flag","unclear"}:
            frame[y:y+size,x:x+size//2]=(38,9,187)
            frame[y:y+size,x+size//2:x+size]=(179,137,10)
            pads={"mark":.16,"flag":0,"unclear":.34}
            pad=int(size*pads[kind])
            frame[y+pad:y+size-pad,x+size//2-size//13:x+size//2+size//13+1]=248
        return frame

    def test_positions_scales_and_nonmatching_flag(self):
        for size in [18,31,46,74]:
            self.assertEqual(inspect_frame(self.frame((100,5),size)),"blocked")
        self.assertNotEqual(inspect_frame(self.frame(kind="flag")),"blocked")
        self.assertIsNone(inspect_frame(self.frame(kind="clean")))
        self.assertEqual(inspect_frame(self.frame(kind="unclear")),"review")

    def test_decoded_picture_and_one_frame_video(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t)
            cv2.imwrite(str(p/"photo.jpg"),self.frame())
            self.assertEqual(scan(p/"photo.jpg","photo")["decision"],"blocked")
            clean=self.frame(kind="clean")
            for i in range(10):
                cv2.imwrite(str(p/f"frame{i:02d}.png"),self.frame() if i==6 else clean)
            subprocess.run(["ffmpeg","-v","error","-framerate","30","-i",str(p/"frame%02d.png"),"-pix_fmt","yuv420p",str(p/"video.mp4")],check=True)
            self.assertEqual(scan(p/"video.mp4","video"),{"decision":"blocked","frame":7})
            (p/"bad.mp4").write_bytes(b"not media")
            with self.assertRaises((ValueError,subprocess.CalledProcessError)):
                scan(p/"bad.mp4","video")

if __name__=="__main__":
    unittest.main()
