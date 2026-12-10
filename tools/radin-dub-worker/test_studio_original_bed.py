from pathlib import Path
import hashlib
import tempfile
import unittest
import wave
from unittest.mock import patch
import subprocess
import studio_original_bed as m

def wav(path, frames=44100):
    path.parent.mkdir(parents=True,exist_ok=True)
    with wave.open(str(path),"wb") as w:
        w.setparams((2,2,44100,0,"NONE","not compressed"))
        w.writeframes(b"\0"*(4*frames))

class OriginalBedTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.models=self.root/"models"
        self.models.mkdir()
        (self.models/"htdemucs.yaml").write_text(m.MODEL_MANIFEST)
        (self.models/m.MODEL_WEIGHT).write_bytes(b"fixture")
        sha=patch.object(m,"MODEL_SHA256",hashlib.sha256(b"fixture").hexdigest())
        sha.start();self.addCleanup(sha.stop)

    def test_selects_only_no_vocals(self):
        calls=[]
        def runner(args, **kw):
            calls.append(args)
            if args[0]=="ffmpeg": wav(Path(args[-1]))
            else: wav(self.root/"bed-work/split/htdemucs/source/no_vocals.wav")
        path=m.prepare_original_bed(self.root,1,models=self.models,runner=runner)
        self.assertEqual(path,self.root/"bed.wav")
        self.assertIn("0:a:0",calls[0])
        self.assertIn("--two-stems",calls[1])
        self.assertIn(str(self.models),calls[1])

    def test_invalid_cached_model_never_starts(self):
        (self.models/m.MODEL_WEIGHT).write_bytes(b"wrong")
        with self.assertRaisesRegex(m.OriginalBedError,"model_unavailable"):
            m.prepare_original_bed(self.root,1,models=self.models,runner=lambda *_a,**_k:self.fail("started"))

    def test_failed_or_missing_stem_has_no_fallback(self):
        def runner(args, **kw):
            if args[0]=="ffmpeg": wav(Path(args[-1]))
            else: wav(self.root/"bed-work/split/htdemucs/source/vocals.wav")
        with self.assertRaisesRegex(m.OriginalBedError,"bed_invalid"):
            m.prepare_original_bed(self.root,1,models=self.models,runner=runner)
        self.assertFalse((self.root/"bed.wav").exists())

    def test_no_source_audio_and_timeout_are_errors(self):
        def runner(args, **kw): raise subprocess.TimeoutExpired(args, 1)
        with self.assertRaisesRegex(m.OriginalBedError,"bed_timeout"):
            m.prepare_original_bed(self.root,1,models=self.models,runner=runner)

if __name__=="__main__":
    unittest.main()
