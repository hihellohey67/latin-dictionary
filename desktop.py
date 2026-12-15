"""Desktop wrapper: serves this folder locally and shows it in its own window (WebView2).

Build the .exe with build_exe.bat. The exe must sit next to index.html and data/.
"""
import http.server
import os
import socket
import socketserver
import sys
import threading

import webview

APP = "Lexicon Latinum"
PORT = 8771  # fixed so the window's saved settings (localStorage) survive restarts; 8765 is AnkiConnect


def base_dir():
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=base_dir(), **kw)

    def log_message(self, *a):  # no console in the windowed exe
        pass

    def end_headers(self):  # always revalidate, so edits to the app files show up at once
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = False


def start_server():
    for port in (PORT, 0):
        try:
            srv = Server(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]


def main():
    root = base_dir()
    if not os.path.exists(os.path.join(root, "data", "words.json")):
        webview.create_window(APP, html=f"<p style='font:16px sans-serif;padding:2em'>Can't find the dictionary data next to the program.<br>"
                                         f"Keep the .exe in the folder that has index.html and the data folder.<br><br>Looked in: {root}</p>")
        webview.start()
        return
    port = start_server()
    webview.create_window(APP, f"http://127.0.0.1:{port}/", width=1220, height=880, min_size=(380, 500))
    storage = os.path.join(os.environ.get("LOCALAPPDATA", root), "LexiconLatinum")
    webview.start(private_mode=False, storage_path=storage)


if __name__ == "__main__":
    main()
