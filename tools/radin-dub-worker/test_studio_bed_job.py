from unittest import TestCase
from unittest.mock import patch
import os
import studio_async as a
import studio_bed_job as b

class BedScope(TestCase):
    def setUp(self):
        self.actor="1234567890"
        self.key=f"private-studio/{self.actor}/12345678-1234-1234-1234-123456789012/"+("a"*24)
        self.token="?token="+"a"*60
        self.base="https://"+a.HOST+a.ROOT
        self.source=self.base+"/sign/instagram-imports/ig/"+self.actor+"/job/v.mp4"+self.token
        self.dest=self.base+"/upload/sign/"+b.BUCKET+"/"+self.key+"/original-bed.wav"+self.token
        self.mix=self.base+"/sign/"+b.BUCKET+"/"+self.key+"/original-bed.wav"+self.token

    def test_scoped_bed_request(self):
        self.assertIn("/original-bed.wav",b.validate(dict(key=self.key,video=self.source,destination=self.dest))[1])
        self.assertIn("/original-bed.wav",b.mix_target(self.mix,self.key))

    def test_cross_actor_and_wrong_bucket_rejected(self):
        for label, src, dest in [("actor",self.source.replace(self.actor,"0987654321"),self.dest),
                                  ("bucket",self.source,self.dest.replace(b.BUCKET,"radin-graphics")),
                                  ("alt host",self.source.replace(a.HOST,"example.com"),self.dest)]:
            with self.subTest(label=label),self.assertRaises(ValueError):
                b.validate(dict(key=self.key,video=src,destination=dest))
        with self.assertRaises(ValueError):
            b.mix_target(self.mix.replace("original-bed.wav","voice.wav"),self.key)

    def test_old_and_new_mix_contract(self):
        meta={"topic":"general","groups":[[["تست",0,200]]]}
        voices=[self.base+"/sign/radin-private-voice-pilots/"+self.key+"/voice-0.json"+self.token]
        out=self.base+"/upload/sign/instagram-imports/"+self.key+"/final-brand-safe-v2.mp4"+self.token
        data=dict(key=self.key,video=self.source,destination=out,voice_parts=voices,meta=meta)
        self.assertEqual(len(a.validate(data)),4)
        preserved={**data,"destination":out.replace("final-brand-safe-v2.mp4","final-original-bed-v1.mp4"),"original_bed":self.mix}
        self.assertEqual(len(a.validate(preserved)),5)
        with self.assertRaises(ValueError):
            a.validate({**preserved,"original_bed":self.mix.replace("original-bed.wav","bad.wav")})
        with self.assertRaises(ValueError):
            a.validate({**preserved,"destination":out})

    def test_disabled_default(self):
        with patch.dict(os.environ,{},clear=True): self.assertIsNone(b.settings())
