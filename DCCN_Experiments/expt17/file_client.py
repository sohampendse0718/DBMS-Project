"""Expt 17.2 - File Client.
Commands:  list | get <file> | put <localfile> | quit
Downloads are saved into ./downloads
"""
import os
import socket

HOST, PORT = "127.0.0.1", 6000
DL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "downloads")
os.makedirs(DL, exist_ok=True)


def recv_line(s):
    buf = b""
    while not buf.endswith(b"\n"):
        ch = s.recv(1)
        if not ch:
            break
        buf += ch
    return buf.decode().strip()


def recv_exact(s, n):
    data = b""
    while len(data) < n:
        chunk = s.recv(min(4096, n - len(data)))
        if not chunk:
            break
        data += chunk
    return data


def main():
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.connect((HOST, PORT))
    print("Connected. Commands: list | get <file> | put <localfile> | quit")
    while True:
        cmd = input("ftp> ").strip()
        if not cmd:
            continue
        parts = cmd.split(maxsplit=1)
        op = parts[0].lower()
        if op == "quit":
            s.sendall(b"QUIT\n")
            break
        if op == "list":
            s.sendall(b"LIST\n")
            status = recv_line(s)
            print(recv_exact(s, int(status.split()[1])).decode())
        elif op == "get" and len(parts) == 2:
            s.sendall(f"GET {parts[1]}\n".encode())
            status = recv_line(s)
            if status.startswith("ERR"):
                print(status)
                continue
            data = recv_exact(s, int(status.split()[1]))
            out = os.path.join(DL, os.path.basename(parts[1]))
            with open(out, "wb") as f:
                f.write(data)
            print(f"Downloaded {len(data)} bytes -> {out}")
        elif op == "put" and len(parts) == 2:
            if not os.path.isfile(parts[1]):
                print("Local file not found")
                continue
            size = os.path.getsize(parts[1])
            s.sendall(f"PUT {os.path.basename(parts[1])} {size}\n".encode())
            with open(parts[1], "rb") as f:
                s.sendfile(f)
            print(recv_line(s))
        else:
            print("Unknown command")
    s.close()


if __name__ == "__main__":
    main()
