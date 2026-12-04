"""Expt 17.3 - Simple HTTP Web Server using raw sockets.
Serves files from ./www (index.html by default). Handles GET, returns 404 otherwise.
Run:  python web_server.py   then open http://127.0.0.1:8080 in a browser.
"""
import mimetypes
import os
import socket
import threading
from datetime import datetime, timezone

HOST, PORT = "127.0.0.1", 8080
WWW = os.path.join(os.path.dirname(os.path.abspath(__file__)), "www")


def response(code, reason, body, ctype="text/html"):
    date = datetime.now(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S GMT")
    head = (f"HTTP/1.1 {code} {reason}\r\n"
            f"Date: {date}\r\n"
            f"Server: PySocketServer/1.0\r\n"
            f"Content-Type: {ctype}\r\n"
            f"Content-Length: {len(body)}\r\n"
            f"Connection: close\r\n\r\n")
    return head.encode() + body


def handle(conn, addr):
    try:
        req = conn.recv(4096).decode(errors="ignore")
        if not req:
            return
        line = req.splitlines()[0]
        print(f"{addr[0]} - {line}")
        method, path, _ = line.split()
        if method != "GET":
            conn.sendall(response(405, "Method Not Allowed", b"<h1>405 Method Not Allowed</h1>"))
            return
        path = path.split("?")[0]
        if path == "/":
            path = "/index.html"
        full = os.path.normpath(os.path.join(WWW, path.lstrip("/")))
        if not full.startswith(WWW) or not os.path.isfile(full):
            conn.sendall(response(404, "Not Found", b"<h1>404 Not Found</h1>"))
            return
        with open(full, "rb") as f:
            body = f.read()
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        conn.sendall(response(200, "OK", body, ctype))
    except (ValueError, OSError):
        conn.sendall(response(400, "Bad Request", b"<h1>400 Bad Request</h1>"))
    finally:
        conn.close()


def main():
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((HOST, PORT))
    srv.listen(5)
    print(f"Web server running at http://{HOST}:{PORT}/")
    while True:
        conn, addr = srv.accept()
        threading.Thread(target=handle, args=(conn, addr), daemon=True).start()


if __name__ == "__main__":
    main()
