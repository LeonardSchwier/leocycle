from __future__ import annotations

import argparse
import mimetypes
import posixpath
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
BASE = "/leocycle/"


def make_handler(directory: Path) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def resolve(self) -> tuple[Path, HTTPStatus]:
            clean = posixpath.normpath(unquote(urlsplit(self.path).path))
            if clean + "/" == BASE or clean.startswith(BASE):
                target = directory / clean[len(BASE) :]
                if target.is_dir():
                    target = target / "index.html"
                if target.resolve().is_relative_to(directory.resolve()) and target.is_file():
                    return target, HTTPStatus.OK
            return directory / "404.html", HTTPStatus.NOT_FOUND

        def respond(self, send_body: bool) -> None:
            target, status = self.resolve()
            data = target.read_bytes()
            self.send_response(status)
            self.send_header("Content-Type", mimetypes.guess_type(target.name)[0] or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if send_body:
                self.wfile.write(data)

        def do_GET(self) -> None:
            self.respond(True)

        def do_HEAD(self) -> None:
            self.respond(False)

        def log_message(self, format: str, *args: object) -> None:
            return

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description="Serve the built demo under /leocycle/ like GitHub Pages")
    parser.add_argument("--port", type=int, default=4173)
    parser.add_argument("--directory", type=Path, default=ROOT / "apps" / "web" / "dist-demo")
    arguments = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", arguments.port), make_handler(arguments.directory))
    print(f"http://127.0.0.1:{arguments.port}{BASE}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
