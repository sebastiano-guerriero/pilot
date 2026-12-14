# The lab's server: this folder on http://127.0.0.1:5196, never cached (its files change often).
# `--lan` serves it to the local network too, to open it on a phone at this Mac's address: only while testing.
import http.server
import os
import sys


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


os.chdir(os.path.dirname(os.path.abspath(__file__)))
host = '0.0.0.0' if '--lan' in sys.argv else '127.0.0.1'
http.server.ThreadingHTTPServer((host, 5196), NoCache).serve_forever()
