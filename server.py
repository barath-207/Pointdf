#!/usr/bin/env python3
"""Pointdf local viewer server and external PDF deep-link receiver."""
from __future__ import annotations
import argparse, http.server, json, os, socketserver, threading, time, urllib.parse, urllib.request, webbrowser
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MAX_BYTES = 200 * 1024 * 1024
ALLOWED_HOSTS = {"resource.cdn.icai.org"}
LAUNCHES = deque(maxlen=100)
LOCK = threading.Lock()
NEXT_ID = 0

def validate_pdf_url(raw):
    p = urllib.parse.urlsplit((raw or "").strip())
    if p.scheme not in {"http", "https"} or not p.hostname:
        raise ValueError("Only http(s) URLs are supported")
    if p.hostname.lower().rstrip(".") not in ALLOWED_HOSTS:
        raise ValueError("Only resource.cdn.icai.org links are accepted")
    if p.username or p.password or not p.path.lower().endswith(".pdf"):
        raise ValueError("A direct ICAI PDF URL is required")
    return urllib.parse.urlunsplit((p.scheme, p.netloc, p.path, p.query, p.fragment))

def publish(url):
    global NEXT_ID
    url = validate_pdf_url(url)
    with LOCK:
        NEXT_ID += 1
        item = {"id": NEXT_ID, "url": url, "created": time.time()}
        LAUNCHES.append(item)
        return item

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)
    def send_json(self, value, status=200):
        b = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(b)
    def do_GET(self):
        p = urllib.parse.urlsplit(self.path)
        if p.path == "/health":
            return self.send_json({"ok": True, "app": "Pointdf"})
        if p.path == "/api/next-launch":
            try: after = int(urllib.parse.parse_qs(p.query).get("after", ["0"])[0])
            except ValueError: after = 0
            with LOCK: item = next((x for x in reversed(LAUNCHES) if x["id"] > after), None)
            return self.send_json(item or {"id": after, "url": None})
        if p.path == "/proxy":
            return self.proxy(p)
        return super().do_GET()
    def do_POST(self):
        if urllib.parse.urlsplit(self.path).path != "/api/open":
            return self.send_error(404)
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if n < 1 or n > 32768: raise ValueError("Invalid request size")
            data = json.loads(self.rfile.read(n).decode())
            item = publish(data.get("url", ""))
            return self.send_json({"ok": True, "launch": item}, 202)
        except Exception as e:
            return self.send_json({"ok": False, "error": str(e)}, 400)
    def proxy(self, parsed):
        try:
            raw = urllib.parse.parse_qs(parsed.query).get("url", [""])[0]
            url = validate_pdf_url(raw)
            p = urllib.parse.urlsplit(url)
            target = urllib.parse.urlunsplit((p.scheme, p.netloc, p.path, p.query, ""))
            req = urllib.request.Request(target, headers={"User-Agent":"Mozilla/5.0 Chrome/120 Safari/537.36","Accept":"application/pdf,*/*"})
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read(MAX_BYTES + 1)
                if len(data) > MAX_BYTES: raise ValueError("PDF exceeds 200 MB")
                if not data.startswith(b"%PDF-"): raise ValueError("Remote response is not a PDF")
            self.send_response(200)
            self.send_header("Content-Type","application/pdf")
            self.send_header("Content-Length",str(len(data)))
            self.send_header("Cache-Control","private, max-age=1800")
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:
            self.send_json({"error":"Could not fetch PDF","detail":str(e)},502)
    def log_message(self, fmt, *args):
        if os.environ.get("POINTDF_DEBUG"): super().log_message(fmt,*args)

class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--host",default="127.0.0.1")
    ap.add_argument("--port",type=int,default=8000)
    ap.add_argument("--no-browser",action="store_true")
    a=ap.parse_args()
    with Server((a.host,a.port),Handler) as httpd:
        base=f"http://127.0.0.1:{a.port}"
        print(f"Pointdf running at {base}")
        print("External URL scheme: pointdf://open?url=<URL-encoded ICAI PDF URL>")
        if not a.no_browser: threading.Timer(.6,lambda:webbrowser.open(base)).start()
        try: httpd.serve_forever(.25)
        except KeyboardInterrupt: print("\nStopping Pointdf…")

if __name__ == "__main__": main()
