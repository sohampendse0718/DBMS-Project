"""Expt 17.1 - Multi-client Chat Server (TCP, threads).
Run:  python chat_server.py        then run chat_client.py in 2+ terminals.
"""
import socket
import threading

HOST, PORT = "127.0.0.1", 5000
clients = {}          # socket -> nickname
lock = threading.Lock()


def broadcast(msg, sender=None):
    with lock:
        for c in list(clients):
            if c is not sender:
                try:
                    c.sendall(msg.encode())
                except OSError:
                    clients.pop(c, None)


def handle(conn, addr):
    try:
        conn.sendall(b"Enter nickname: ")
        name = conn.recv(1024).decode().strip() or f"{addr[0]}:{addr[1]}"
        with lock:
            clients[conn] = name
        print(f"[+] {name} connected from {addr}")
        broadcast(f"*** {name} joined the chat ***\n", conn)
        while True:
            data = conn.recv(1024)
            if not data or data.decode().strip() == "/quit":
                break
            broadcast(f"{name}: {data.decode().strip()}\n", conn)
    except (ConnectionResetError, OSError):
        pass
    finally:
        with lock:
            name = clients.pop(conn, "someone")
        conn.close()
        print(f"[-] {name} disconnected")
        broadcast(f"*** {name} left the chat ***\n")


def main():
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((HOST, PORT))
    srv.listen()
    print(f"Chat server listening on {HOST}:{PORT}")
    while True:
        conn, addr = srv.accept()
        threading.Thread(target=handle, args=(conn, addr), daemon=True).start()


if __name__ == "__main__":
    main()
