"""Authenticated, bounded smoke-test endpoint. Never invokes paid APIs."""
import hmac
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import subtitle_pilot

MIB = 1024 * 1024
LIMITS = {"video.mp4": 39*MIB, "voice.wav": 9*MIB, "anchors.json": 16384}
PACKET_LIMIT = sum(LIMITS.values()) + 4096
RENDER = Path(__file__).with_name("render_dub.py")
SLOT = threading.BoundedSemaphore(1)
TOPICS = {"general", "science", "economy", "culture", "sports"}

def unpack(bundle, directory):
    with zipfile.ZipFile(bundle) as archive:
        members = archive.infolist()
        names = {m.filename for m in members}
        if not {"video.mp4", "voice.wav"} <= names <= LIMITS.keys() or len(members) != len(names):
            raise ValueError("invalid input names")
        for member in members:
            if member.compress_type != zipfile.ZIP_STORED or not 0 < member.file_size <= LIMITS[member.filename]:
                raise ValueError("invalid input size/type")
            with archive.open(member) as source, (directory/member.filename).open("wb") as target:
                shutil.copyfileobj(source, target, 64*1024)

class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(20)

    def log_message(self, *_):
        pass

    def reply(self, status, payload):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == "/healthz":
            self.reply(200, b'{"ok":true,"mode":"private-pilot"}')
        else:
            self.reply(404, b'{"error":"not_found"}')

    def render_subtitles(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if not (0 < length <= subtitle_pilot.MAX_PACKET) or self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type") != "application/octet-stream":
            self.reply(400, b'{"error":"invalid_request"}')
            return
        if not SLOT.acquire(blocking=False):
            self.reply(503, b'{"error":"busy"}')
            return
        try:
            with tempfile.TemporaryDirectory(prefix="radin-subtitle-") as path:
                work = Path(path)
                try:
                    end = subtitle_pilot.receive(self.rfile, length, work)
                    output = subtitle_pilot.render(work, end)
                except subprocess.TimeoutExpired:
                    self.reply(504, b'{"error":"render_timeout"}')
                    return
                except (ValueError, KeyError, OSError, subprocess.CalledProcessError):
                    self.reply(422, b'{"error":"render_rejected"}')
                    return
                self.send_response(200)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Length", str(output.stat().st_size))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                with output.open("rb") as f:
                    shutil.copyfileobj(f, self.wfile, 64*1024)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            pass
        finally:
            SLOT.release()

    def do_POST(self):
        if self.path not in {"/v1/render", "/v1/subtitles"}:
            self.reply(404, b'{"error":"not_found"}')
            return
        expected = "Bearer " + self.server.render_token
        provided = self.headers.get("Authorization", "")
        if not hmac.compare_digest(provided.encode("latin-1"), expected.encode("ascii")):
            self.reply(401, b'{"error":"unauthorized"}')
            return
        if self.path == "/v1/subtitles":
            self.render_subtitles()
            return
        topic = self.headers.get("X-Radin-Topic", "general")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if (not 0 < length <= PACKET_LIMIT or self.headers.get("Transfer-Encoding")
                or self.headers.get("Content-Type") != "application/zip" or topic not in TOPICS):
            self.reply(400, b'{"error":"invalid_request"}')
            return
        if not SLOT.acquire(blocking=False):
            self.reply(503, b'{"error":"busy"}')
            return
        try:
            with tempfile.TemporaryDirectory(prefix="radin-pilot-") as path:
                work = Path(path)
                bundle = work/"input.zip"
                try:
                    with bundle.open("wb") as f:
                        while length:
                            chunk = self.rfile.read(min(length, 64*1024))
                            if not chunk:
                                raise ValueError("truncated")
                            f.write(chunk)
                            length -= len(chunk)
                    unpack(bundle, work)
                except (ValueError, RuntimeError, EOFError, zipfile.BadZipFile, socket.timeout):
                    self.reply(400, b'{"error":"invalid_input"}')
                    return
                bundle.unlink()
                output = work/"output.mp4"
                cmd = [sys.executable, str(RENDER), "--video", str(work/"video.mp4"),
                       "--voice", str(work/"voice.wav"), "--output", str(output), "--topic", topic]
                if (work/"anchors.json").exists():
                    cmd += ["--anchors", str(work/"anchors.json")]
                try:
                    proc = subprocess.Popen(cmd, start_new_session=True, stdout=subprocess.DEVNULL,
                                            stderr=subprocess.DEVNULL, env={"PATH":os.environ["PATH"]})
                    try:
                        code = proc.wait(timeout=120)
                    except subprocess.TimeoutExpired:
                        import signal
                        os.killpg(proc.pid, signal.SIGKILL)
                        proc.wait()
                        self.reply(504, b'{"error":"render_timeout"}')
                        return
                except OSError:
                    self.reply(500, b'{"error":"render_unavailable"}')
                    return
                if code or not output.is_file() or not 0 < output.stat().st_size <= 49*MIB:
                    self.reply(422, b'{"error":"render_rejected"}')
                    return
                self.send_response(200)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Length", str(output.stat().st_size))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                with output.open("rb") as f:
                    shutil.copyfileobj(f, self.wfile, 64*1024)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            pass
        finally:
            SLOT.release()

def main():
    token = os.environ.get("RADIN_RENDER_TOKEN", "")
    if len(token) < 32 or not token.isascii():
        raise SystemExit("Set the private pilot token before starting")
    with ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "10000"))), Handler) as server:
        server.render_token = token
        server.serve_forever()

if __name__ == "__main__":
    main()
