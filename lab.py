import argparse
from contextlib import contextmanager
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading
import time

HERE = Path(__file__).resolve().parent


@contextmanager
def hosting(root, host="127.0.0.1", port=0):
    root = Path(root).resolve()
    manifest = json.loads((root/"lab.json").read_text(encoding="utf-8"))

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args):
            super().__init__(*args, directory=root)

        def log_message(self, fmt, *args):
            pass

        def guess_type(self, path):
            mime = super().guess_type(path)
            return mime + "; charset=utf-8" if mime == "text/plain" else mime

        def do_GET(self):
            delay = manifest.get("delay_ms", {}).get(self.path.split("?")[0], 0)
            if delay:
                time.sleep(delay/1000)
            try:
                super().do_GET()
            except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
                return

        def end_headers(self):
            self.send_header("Cache-Control", "no-store")
            for name, value in manifest.get("headers", {}).get(self.path.split("?")[0], {}).items():
                self.send_header(name, value)
            super().end_headers()

    with ThreadingHTTPServer((host, port), Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    import os
    parser = argparse.ArgumentParser()
    parser.add_argument("site", default="dist", nargs="?")
    args = parser.parse_args()
    # 仅新增 LAB_HOST / LAB_PORT 环境变量覆盖（容器内 0.0.0.0:8000，本地默认 127.0.0.1 + 随机端口）
    with hosting(args.site,
                 os.environ.get("LAB_HOST", "127.0.0.1"),
                 int(os.environ.get("LAB_PORT", "0"))) as url:
        print(url, flush=True)
        threading.Event().wait()
