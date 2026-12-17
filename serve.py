#!/usr/bin/env python3
"""Fast static server for Bamboo Hollow (no dependencies).

Speed features:
  * HTTP/1.1 keep-alive + TCP_NODELAY (no per-request connection setup)
  * serves pre-compressed .br / .gz siblings when present, otherwise
    gzip-compresses compressible text on the fly and caches it in memory
  * ETag / 304 revalidation and sensible Cache-Control headers
"""

import gzip
import http.server
import mimetypes
import os
import socket
import sys
import threading
import urllib.parse
import webbrowser
from io import BytesIO

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)

for ext, kind in (
    (".js", "text/javascript"),
    (".mjs", "text/javascript"),
    (".css", "text/css"),
    (".json", "application/json"),
    (".gltf", "model/gltf+json"),
    (".glb", "model/gltf-binary"),
    (".webp", "image/webp"),
    (".svg", "image/svg+xml"),
    (".wasm", "application/wasm"),
    (".md", "text/markdown"),
    (".hdr", "application/octet-stream"),
    (".woff2", "font/woff2"),
):
    mimetypes.add_type(kind, ext)

COMPRESSIBLE = {
    ".html", ".htm", ".js", ".mjs", ".css", ".json", ".gltf", ".glb",
    ".bin", ".hdr", ".wasm", ".svg", ".txt", ".md", ".xml", ".map", ".webmanifest",
}
GZIP_MIN_SIZE = 512
GZIP_CACHE = {}
GZIP_CACHE_LOCK = threading.Lock()
GZIP_CACHE_MAX_ENTRIES = 256


def _accepts(header, coding):
    """True when the Accept-Encoding header allows the given coding."""
    if not header:
        return False
    for part in header.lower().split(","):
        bits = part.strip().split(";")
        name = bits[0].strip()
        if name != coding and not (coding == "gzip" and name == "x-gzip"):
            continue
        q = 1.0
        for param in bits[1:]:
            param = param.strip()
            if param.startswith("q="):
                try:
                    q = float(param[2:])
                except ValueError:
                    q = 0.0
        if q > 0:
            return True
    return False


class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True
    timeout = 60

    def log_message(self, fmt, *args):
        pass

    def _error(self, code, message):
        body = message.encode("utf-8", "replace")
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
        return None

    def send_head(self):
        if self.command not in ("GET", "HEAD"):
            return self._error(501, "Unsupported method")

        raw_path = urllib.parse.urlsplit(self.path).path
        path = urllib.parse.unquote(raw_path)
        if "\x00" in path:
            return self._error(400, "Bad request")

        parts = [p for p in path.split("/") if p not in ("", ".")]
        if any(p == ".." for p in parts):
            return self._error(404, "Not found")
        # Never serve pre-compressed sidecars or hidden tooling directly.
        if any(p.startswith(".") for p in parts) or any(p.endswith((".br", ".gz")) for p in parts):
            return self._error(404, "Not found")

        fs_path = os.path.join(ROOT, *parts) if parts else ROOT
        if os.path.isdir(fs_path):
            if not path.endswith("/"):
                self.send_response(301)
                self.send_header("Location", raw_path + "/")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return None
            fs_path = os.path.join(fs_path, "index.html")
        if not os.path.isfile(fs_path):
            return self._error(404, "Not found")

        try:
            st = os.stat(fs_path)
        except OSError:
            return self._error(404, "Not found")

        ext = os.path.splitext(fs_path)[1].lower()
        ctype = mimetypes.guess_type(fs_path)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json", "image/svg+xml", "model/gltf+json"):
            ctype += "; charset=utf-8" if "charset" not in ctype else ""

        if parts and parts[0] in ("assets", "vendor"):
            cache_control = "public, max-age=86400"
        else:
            cache_control = "no-cache"
        etag = f'"{st.st_size:x}-{st.st_mtime_ns:x}"'

        inm = self.headers.get("If-None-Match")
        if inm and (inm.strip() == "*" or etag in [t.strip() for t in inm.split(",")]):
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", cache_control)
            self.send_header("Vary", "Accept-Encoding")
            self.end_headers()
            return None

        encoding = None
        body = None
        file_obj = None
        length = st.st_size

        if ext in COMPRESSIBLE and st.st_size >= GZIP_MIN_SIZE:
            ae = self.headers.get("Accept-Encoding", "")
            if _accepts(ae, "br"):
                candidate = fs_path + ".br"
                if _fresh_sidecar(candidate, st):
                    file_obj = open(candidate, "rb")
                    encoding = "br"
                    length = os.path.getsize(candidate)
            if encoding is None and _accepts(ae, "gzip"):
                candidate = fs_path + ".gz"
                if _fresh_sidecar(candidate, st):
                    file_obj = open(candidate, "rb")
                    encoding = "gzip"
                    length = os.path.getsize(candidate)
                else:
                    body = _gzip_cached(fs_path, st)
                    if body is not None:
                        encoding = "gzip"
                        length = len(body)

        if file_obj is None and body is None:
            try:
                file_obj = open(fs_path, "rb")
            except OSError:
                return self._error(404, "Not found")

        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(length))
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", cache_control)
        self.send_header("Access-Control-Allow-Origin", "*")
        if ext in COMPRESSIBLE:
            self.send_header("Vary", "Accept-Encoding")
        if encoding:
            self.send_header("Content-Encoding", encoding)
        self.end_headers()

        if body is not None:
            return BytesIO(body)
        return file_obj

    def copyfile(self, source, outputfile):
        try:
            while True:
                chunk = source.read(256 * 1024)
                if not chunk:
                    break
                outputfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def handle(self):
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, TimeoutError, socket.timeout):
            pass


def _fresh_sidecar(candidate, source_stat):
    try:
        cs = os.stat(candidate)
    except OSError:
        return False
    # Allow a small timestamp skew between the source and its sidecar.
    return cs.st_mtime_ns >= source_stat.st_mtime_ns - 2_000_000_000 and cs.st_size > 0


def _gzip_cached(fs_path, source_stat):
    key = (fs_path, source_stat.st_size, source_stat.st_mtime_ns)
    with GZIP_CACHE_LOCK:
        cached = GZIP_CACHE.get(key)
    if cached is not None:
        return cached
    try:
        with open(fs_path, "rb") as f:
            raw = f.read()
        packed = gzip.compress(raw, compresslevel=6, mtime=0)
    except OSError:
        return None
    if len(packed) >= len(raw):
        return None
    with GZIP_CACHE_LOCK:
        if len(GZIP_CACHE) >= GZIP_CACHE_MAX_ENTRIES:
            GZIP_CACHE.clear()
        GZIP_CACHE[key] = packed
    return packed


class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def pick_port(start):
    for port in range(start, start + 12):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    return start


def main():
    port = pick_port(int(sys.argv[1]) if len(sys.argv) > 1 else 8080)
    url = f"http://localhost:{port}/"
    print(f"Bamboo Hollow running at {url}")
    print("Press Ctrl+C to stop.")
    if not os.environ.get("BAMBOO_NO_OPEN"):
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        Server(("127.0.0.1", port), Handler).serve_forever()
    except OSError as exc:
        print(f"Could not bind port {port}: {exc}")
        sys.exit(1)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped.")
