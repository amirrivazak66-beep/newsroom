import tempfile
import unittest
import zipfile
from pathlib import Path
from pilot_web import STUDIO_HEAD, RULE, STUDIO, check_studio_ass, unpack

TEXT = r"{\an2\pos(360,1167)\xshad0\yshad10\blur0.45}" + "\u202bسلام\u202c"
def sample(text=TEXT, rule=RULE):
    return STUDIO_HEAD + (
        f"Dialogue: 0,0:00:00.00,0:00:48.00,Studio,,0,0,0,,{text}\n"
        f"Dialogue: 1,0:00:00.00,0:00:48.00,Studio,,0,0,0,,{rule}\n"
    )

class StudioScope(unittest.TestCase):
    def test_exact_preset(self):
        check_studio_ass(sample())
    def test_fails_closed_on_extra_markup(self):
        for text in (TEXT+r"{\i1}", TEXT+r"\Nthird", TEXT.replace("سلام", "س<لام")):
            with self.assertRaises(ValueError):
                check_studio_ass(sample(text=text))
        with self.assertRaises(ValueError):
            check_studio_ass(sample(rule=RULE+" l 20 1"))
    def test_fails_closed_on_bad_times(self):
        with self.assertRaises(ValueError):
            check_studio_ass(sample().replace("48.00","49.00"))
    def test_rejects_unexpected_and_missing_entries(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            for names in (["video.mp4"], [*STUDIO, "../over.mp4"]):
                with zipfile.ZipFile(root/"p.zip","w") as archive:
                    for name in names:
                        archive.writestr(name,b"bounded")
                with self.assertRaises(ValueError):
                    unpack(root/"p.zip",root,STUDIO,STUDIO.keys())
