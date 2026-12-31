import json
import os
import shutil
import subprocess
import sys
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote

HOST = "127.0.0.1"
PORT = 9753
BASE_DIR = Path(__file__).resolve().parent
DOWNLOADS_DIR = BASE_DIR / "downloads"
DOWNLOADS_DIR.mkdir(exist_ok=True)


def has_yt_dlp() -> bool:
    if shutil.which("yt-dlp"):
        return True
    try:
        res = subprocess.run(
            [sys.executable, "-m", "yt_dlp", "--version"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        return res.returncode == 0
    except Exception:
        return False


def has_ffmpeg() -> bool:
    return shutil.which("ffmpeg") is not None


def yt_dlp_cmd() -> list[str]:
    if shutil.which("yt-dlp"):
        return ["yt-dlp"]
    return [sys.executable, "-m", "yt_dlp"]


class Handler(BaseHTTPRequestHandler):
    def _send_cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json(self, code: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self):
        if self.path == "/api/health":
            self._send_json(
                200,
                {
                    "ok": True,
                    "ytDlp": has_yt_dlp(),
                    "ffmpeg": has_ffmpeg(),
                },
            )
            return

        if self.path.startswith("/files/"):
            rel = unquote(self.path[len("/files/") :])
            target = (DOWNLOADS_DIR / rel).resolve()
            if not str(target).startswith(str(DOWNLOADS_DIR.resolve())) or not target.is_file():
                self.send_error(404, "File not found")
                return

            size = target.stat().st_size
            self.send_response(200)
            self._send_cors()
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", f'attachment; filename="{target.name}"')
            self.send_header("Content-Length", str(size))
            self.end_headers()
            with open(target, "rb") as f:
                shutil.copyfileobj(f, self.wfile, length=1024 * 256)
            return

        self.send_error(404, "Not found")

    def do_POST(self):
        if self.path != "/api/download":
            self.send_error(404, "Not found")
            return

        if not has_yt_dlp():
            self._send_json(
                500,
                {"ok": False, "error": "أداة yt-dlp غير مثبتة. شغّل start.bat لتثبيتها تلقائياً."},
            )
            return

        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception:
            self._send_json(400, {"ok": False, "error": "Invalid JSON"})
            return

        url = (data.get("url") or "").strip()
        quality = str(data.get("quality") or "1080")
        fmt = (data.get("format") or "mp4").lower()
        if not url:
            self._send_json(400, {"ok": False, "error": "Missing video URL"})
            return

        job_id = uuid.uuid4().hex[:10]
        job_dir = DOWNLOADS_DIR / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        out_tmpl = str(job_dir / "%(title).90s.%(ext)s")

        cmd = yt_dlp_cmd() + ["--no-playlist", "-o", out_tmpl]
        ffmpeg_ok = has_ffmpeg()

        if fmt == "audio" or quality == "audio":
            if ffmpeg_ok:
                cmd += ["-x", "--audio-format", "mp3", "--audio-quality", "0"]
            else:
                cmd += ["-f", "bestaudio/best"]
        else:
            q_num = int(quality) if quality.isdigit() else 1080
            if ffmpeg_ok:
                cmd += [
                    "-f",
                    f"bv*[height<={q_num}][ext=mp4]+ba[ext=m4a]/bv*[height<={q_num}]+ba/b[height<={q_num}]/b",
                    "--merge-output-format",
                    "mp4",
                ]
            else:
                cmd += ["-f", f"b[height<={q_num}][ext=mp4]/b[height<={q_num}]/b"]

        cmd.append(url)

        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        except subprocess.TimeoutExpired:
            self._send_json(504, {"ok": False, "error": "انتهت مهلة التحميل."})
            return

        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout or "yt-dlp failed").strip().splitlines()[-1]
            self._send_json(500, {"ok": False, "error": err})
            return

        files = [p for p in job_dir.iterdir() if p.is_file()]
        if not files:
            self._send_json(500, {"ok": False, "error": "لم يتم العثور على الملف بعد التحميل."})
            return

        file_path = files[0]
        download_url = f"http://{HOST}:{PORT}/files/{job_id}/{quote(file_path.name)}"
        self._send_json(
            200,
            {
                "ok": True,
                "downloadUrl": download_url,
                "filename": file_path.name,
            },
        )


def main():
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"YTDownloader Local Server running at http://{HOST}:{PORT}")
    print(f"yt-dlp: {'OK' if has_yt_dlp() else 'MISSING'} | ffmpeg: {'OK' if has_ffmpeg() else 'NOT FOUND (fallback mode)'}")
    server.serve_forever()


if __name__ == "__main__":
    main()
