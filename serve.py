#!/usr/bin/env python3
"""Preview current site files without stale UI caching, with MP4 byte ranges."""

import argparse
import errno
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import shutil


class PreviewHandler(SimpleHTTPRequestHandler):
    def is_live_asset(self):
        path = Path(self.translate_path(self.path))
        return path.is_dir() or path.suffix.lower() in {".html", ".css", ".js", ".json"}

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        if self.is_live_asset():
            self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

    def send_head(self):
        self.byte_range = None
        # SimpleHTTPRequestHandler otherwise returns 304 for cached HTML/JS.
        # Local preview must return today's files even from a previously open tab.
        if self.is_live_asset():
            for header in ("If-Modified-Since", "If-None-Match"):
                if header in self.headers:
                    del self.headers[header]
        request_range = self.headers.get("Range")
        path = Path(self.translate_path(self.path))
        try:
            path.resolve().relative_to(Path(self.directory).resolve())
        except ValueError:
            self.send_error(403, "Path is outside the preview directory")
            return None
        if request_range is None or not path.is_file():
            return super().send_head()

        size = path.stat().st_size
        match = re.fullmatch(r"bytes=(\d*)-(\d*)", request_range.strip()) if len(request_range) < 128 else None
        start = end = None
        if match and any(match.groups()) and size:
            first, last = match.groups()
            if first:
                start = int(first)
                end = min(int(last), size - 1) if last else size - 1
            elif int(last) > 0:
                start, end = max(0, size - int(last)), size - 1
        if start is None or start >= size or start > end:
            self.send_response(416)
            self.send_header("Content-Range", "bytes */" + str(size))
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None

        try:
            stream = path.open("rb")
        except OSError:
            self.send_error(404, "File not found")
            return None
        self.byte_range = (start, end)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(str(path)))
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Content-Range", "bytes {}-{}/{}".format(start, end, size))
        self.send_header("Last-Modified", self.date_time_string(path.stat().st_mtime))
        self.end_headers()
        stream.seek(start)
        return stream

    def copyfile(self, source, outputfile):
        try:
            if self.byte_range is None:
                shutil.copyfileobj(source, outputfile)
                return
            remaining = self.byte_range[1] - self.byte_range[0] + 1
            while remaining:
                chunk = source.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                outputfile.write(chunk)
                remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass  # Browsers cancel a transfer when switching recordings.


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8093)
    parser.add_argument("--bind", default="127.0.0.1")
    args = parser.parse_args()
    directory = Path(__file__).resolve().parent
    revision = re.search(r'name="waiterlab-revision" content="([^"]+)"', (directory / "index.html").read_text())
    preview_url = "http://{}:{}/{}".format(args.bind, args.port, "?v=" + revision.group(1) if revision else "")
    handler = functools.partial(PreviewHandler, directory=str(directory))
    try:
        server = ThreadingHTTPServer((args.bind, args.port), handler)
    except OSError as exc:
        if exc.errno != errno.EADDRINUSE:
            raise
        parser.exit(2, "Port {} is already in use. If the preview is already running, open "
                    "{}\n"
                    "To run another preview, choose a free port with --port.\n".format(
                        args.port, preview_url))
    print("WaiterLab preview: " + preview_url, flush=True)
    print("Serving {} (page and UI caching disabled)".format(directory), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
