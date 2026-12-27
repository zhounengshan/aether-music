#!/usr/bin/env python3
"""
Aether Sound Local Dev Server & CORS Proxy
Zero dependencies (uses Python 3 standard library only).
Run: python3 dev_server.py [port]
"""

import http.server
import json
import os
import socketserver
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

TARGET_BASE = "https://flac.music.hi.cn"
ALLOWED_ACTS = {"search", "getUrl", "getLyric", "song", "album", "playlist", "getShare"}
UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

_session_cookie = ""
_cookie_expiry = 0.0
_ssl_ctx = ssl.create_default_context()


def get_session_cookie():
    global _session_cookie, _cookie_expiry
    now = time.time()
    if _session_cookie and now < _cookie_expiry:
        return _session_cookie
    try:
        req = urllib.request.Request(f"{TARGET_BASE}/", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=12, context=_ssl_ctx) as resp:
            sc = resp.headers.get("Set-Cookie")
            if sc:
                _session_cookie = sc.split(";")[0]
                _cookie_expiry = now + 1800
    except Exception:
        pass
    return _session_cookie


class AetherHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/proxy":
            qs = urllib.parse.parse_qs(parsed.query)
            act = (qs.get("act") or [""])[0]
            if act == "ping":
                self._send_json(200, {"code": 0, "msg": "pong", "provider": "local-python"})
                return
            if act == "download":
                self._handle_download(qs)
                return
            self._send_json(400, {"code": -1, "msg": f"Unsupported GET act: {act}"})
            return
        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/api/proxy":
            self._send_json(404, {"code": -1, "msg": "Not found"})
            return

        qs = urllib.parse.parse_qs(parsed.query)
        act = (qs.get("act") or [""])[0]
        if act not in ALLOWED_ACTS:
            self._send_json(400, {"code": -1, "msg": f"Unsupported action: {act}"})
            return

        length = int(self.headers.get("Content-Length") or "0")
        body = self.rfile.read(length) if length > 0 else b""

        try:
            cookie = get_session_cookie()
            headers = {
                "User-Agent": UA,
                "Referer": f"{TARGET_BASE}/",
                "Origin": TARGET_BASE,
                "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
                "Accept": "application/json, text/plain, */*",
            }
            if cookie:
                headers["Cookie"] = cookie

            req = urllib.request.Request(
                f"{TARGET_BASE}/ajax.php?act={urllib.parse.quote(act)}",
                data=body,
                headers=headers,
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=20, context=_ssl_ctx) as resp:
                data = resp.read()
                sc = resp.headers.get("Set-Cookie")
                if sc:
                    global _session_cookie, _cookie_expiry
                    _session_cookie = sc.split(";")[0]
                    _cookie_expiry = time.time() + 1800
                self.send_response(resp.status)
                self.send_header("Content-Type", "application/json; charset=UTF-8")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)
        except urllib.error.HTTPError as e:
            self._send_json(e.code, {"code": -1, "msg": f"Upstream HTTP {e.code}"})
        except Exception as e:
            self._send_json(502, {"code": -1, "msg": f"Proxy error: {e}"})

    def _handle_download(self, qs):
        target_url = (qs.get("url") or [""])[0]
        filename = (qs.get("filename") or ["track.mp3"])[0]
        if not target_url.startswith(("http://", "https://")):
            self._send_json(400, {"code": -1, "msg": "Invalid url"})
            return
        try:
            req = urllib.request.Request(target_url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60, context=_ssl_ctx) as resp:
                self.send_response(200)
                self.send_header("Content-Type", resp.headers.get("Content-Type", "application/octet-stream"))
                cl = resp.headers.get("Content-Length")
                if cl:
                    self.send_header("Content-Length", cl)
                encoded = urllib.parse.quote(filename)
                self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{encoded}")
                self.end_headers()
                while True:
                    chunk = resp.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except Exception as e:
            self._send_json(502, {"code": -1, "msg": f"Download proxy error: {e}"})

    def _send_json(self, status, payload):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=UTF-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, fmt, *args):
        sys.stdout.write(f"[Aether] {self.address_string()} - {fmt % args}\n")
        sys.stdout.flush()


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
    server = ThreadingHTTPServer(("0.0.0.0", port), AetherHandler)
    print(f"Aether Sound running at http://localhost:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.server_close()
