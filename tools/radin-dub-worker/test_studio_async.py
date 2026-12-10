import base64,json,tempfile,subprocess,unittest
from pathlib import Path
from unittest.mock import patch
import studio_async

TOK="abc."+("m"*120)+".proof"
ROOT="https://"+studio_async.HOST+studio_async.ROOT
KEY="private-studio/123456789/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/"+("a"*24)
def job():
 return {"key":KEY,"video":ROOT+"/sign/instagram-imports/ig/123456789/some-media/0.mp4?token="+TOK,
   "destination":ROOT+"/upload/sign/instagram-imports/"+KEY+"/final.mp4?token="+TOK,
   "voice_parts":[ROOT+"/sign/radin-private-voice-pilots/"+KEY+"/voice-0.json?token="+TOK],
   "meta":{"topic":"general","groups":[[["صدای",80,500],["آزمایش",510,900]]]}}
class AsyncRender(unittest.TestCase):
 def test_boundaries(self):
  self.assertEqual(len(studio_async.validate(job())[2]),1)
  branded=job();branded["destination"]=branded["destination"].replace("final.mp4","final-brand-safe-v2.mp4")
  self.assertIn("final-brand-safe-v2.mp4",studio_async.validate(branded)[1])
  for key,replace in (("video",lambda u:u.replace(studio_async.HOST,"127.0.0.1")),("video",lambda u:u.replace("/0.mp4","/%2e%2e/0.mp4")),
                      ("destination",lambda u:u.replace("final.mp4","other.mp4")),("video",lambda u:u.replace("123456789","123456700"))):
   j=job()
   j[key]=replace(j[key])
   with self.assertRaises(ValueError):studio_async.validate(j)
 def test_stage_errors_are_safe_and_precise(self):
  with self.assertRaisesRegex(studio_async.RenderStageError, "^media_render_timeout$"):
   with studio_async.stage("media_render"):
    raise subprocess.TimeoutExpired(["no logging of arguments"], 250)
  with patch.object(studio_async,"read_into",side_effect=OSError("private capability")):
   with self.assertRaisesRegex(studio_async.RenderStageError, "^source_read_failed$"):
    studio_async.run(studio_async.validate(job()))
 def test_uses_cached_audio_and_uploads_real_mp4(self):
  with tempfile.TemporaryDirectory() as work:
   d=Path(work)
   subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=blue:s=360x640:r=24","-t","2","-c:v","libx264","input.mp4"],cwd=d,check=True)
   subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","sine=340","-t","1.8","voice.mp3"],cwd=d,check=True)
   def read(target,fp,cap):
    fp.write((d/"input.mp4").read_bytes() if "/instagram-imports/" in target else json.dumps(
      {"data":base64.b64encode((d/"voice.mp3").read_bytes()).decode()}).encode())
   def put(target,file):
    self.assertTrue(target.startswith("/storage/v1/object/upload/sign/instagram-imports/"))
    (d/"final.mp4").write_bytes(file.read_bytes())
   with patch.object(studio_async,"read_into",read),patch.object(studio_async,"upload",put):
    studio_async.run(studio_async.validate(job()))
   report=studio_async.studio_words.probe(d,"final.mp4","mov")
   self.assertEqual({s["codec_name"] for s in report["streams"]},{"h264","aac"})
if __name__=="__main__":unittest.main()
