"""Expt 17.2 - File Server (TCP).
Commands from client:  LIST | GET <name> | PUT <name> <size>
Files are served from / saved into the ./shared folder.
Run:  python file_server.py
"""
import os
import socket
import threading

HOST, PORT = "127.0.0.1", 6000
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "shared")
os.makedirs(ROOT, exist_ok=True)


def recv_line(conn):
    buf = b""
    while not buf.endswith(b"\n"):
        ch = conn.recv(1)
        if not ch:
            break
        buf += ch
    return buf.decode().strip()


def safe_path(name):
    return os.path.join(ROOT, os.path.basename(name))   # blocks ../ traversal


def handle(conn, addr):
    print(f"[+] {addr} connected")
    try:
        while True:
            cmd = recv_line(conn)
            if not cmd or cmd == "QUIT":
                break
            parts = cmd.split()
            op = parts[0].upper()
            if op == "LIST":
                files = "\n".join(os.listdir(ROOT)) or "(empty)"
                data = files.encode()
                conn.sendall(f"OK {len(data)}\n".encode() + data)
            elif op == "GET" and len(parts) == 2:
                path = safe_path(parts[1])
                if not os.path.isfile(path):
                    conn.sendall(b"ERR File not found\n")
                    continue
                size = os.path.getsize(path)
                conn.sendall(f"OK {size}\n".encode())
                with open(path, "rb") as f:
                    conn.sendfile(f)
                print(f"    sent {parts[1]} ({size} bytes)")
            elif op == "PUT" and len(parts) == 3:
                size, got = int(parts[2]), 0
                with open(safe_path(parts[1]), "wb") as f:
                    while got < size:
                        chunk = conn.recv(min(4096, size - got))
                        if not chunk:
                            break
                        f.write(chunk)
                        got += len(chunk)
                conn.sendall(f"OK Received {got} bytes\n".encode())
                print(f"    received {parts[1]} ({got} bytes)")
            else:
                conn.sendall(b"ERR Unknown command\n")
    finally:
        conn.close()
        print(f"[-] {addr} disconnected")


def main():
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((HOST, PORT))
    srv.listen()
    print(f"File server on {HOST}:{PORT}, sharing {ROOT}")
    while True:
        conn, addr = srv.accept()
        threading.Thread(target=handle, args=(conn, addr), daemon=True).start()


if __name__ == "__main__":
    main()
