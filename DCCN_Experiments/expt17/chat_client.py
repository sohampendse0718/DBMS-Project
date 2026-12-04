"""Expt 17.1 - Chat Client. Type messages; /quit to exit."""
import socket
import sys
import threading

HOST, PORT = "127.0.0.1", 5000


def receive(sock):
    while True:
        try:
            data = sock.recv(1024)
            if not data:
                break
            print(data.decode(), end="", flush=True)
        except OSError:
            break
    print("\nDisconnected from server.")


def main():
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.connect((HOST, PORT))
    threading.Thread(target=receive, args=(sock,), daemon=True).start()
    for line in sys.stdin:
        sock.sendall(line.encode())
        if line.strip() == "/quit":
            break
    sock.close()


if __name__ == "__main__":
    main()
