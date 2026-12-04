# Experiment 18 – Protocol Analysis using Wireshark

**Aim:** Capture and analyse ARP, ICMP, DNS, TCP, HTTP, FTP and DHCP packets with Wireshark.

**Tip:** You can use the Expt 17 Python servers as traffic generators. To capture 127.0.0.1 traffic on Windows, select the **Adapter for loopback traffic capture** (Npcap Loopback) interface.

## Setup
1. Install Wireshark (and Npcap when the installer asks; tick *Support loopback traffic*).
2. Open Wireshark → double-click your active interface (**Wi-Fi** / **Ethernet**) to start capturing.
3. Generate traffic as described below, then press the red **Stop** button.
4. Type a **display filter** in the green bar and press Enter.

## 1. ARP
- Command: `arp -d *` (Admin CMD), then `ping <your gateway IP>`
- Filter: `arp`
- Look at: Opcode 1 = request ("Who has 192.168.1.1? Tell …"), Opcode 2 = reply; sender/target MAC and IP; broadcast destination `ff:ff:ff:ff:ff:ff` in the request.

## 2. ICMP (ping)
- Command: `ping google.com`
- Filter: `icmp`
- Look at: Type 8 = Echo request, Type 0 = Echo reply, Identifier, Sequence number, TTL in the IP header, round-trip time.

## 3. DNS
- Command: `ipconfig /flushdns` then `nslookup www.example.com`
- Filter: `dns`
- Look at: UDP port 53, Transaction ID (same in query and response), Query type A/AAAA, Answers section with the resolved IP, flags (QR bit, recursion desired/available).

## 4. TCP 3-way handshake & teardown
- Run `python web_server.py` (Expt 17) and open `http://127.0.0.1:8080` (capture on the loopback adapter). Or open any website.
- Filter: `tcp.port == 8080` (or `tcp.flags.syn == 1`)
- Look at: **SYN → SYN-ACK → ACK** (Seq/Ack numbers: client ISN x, server ISN y, Ack = x+1, y+1); window size; **FIN/ACK** teardown.
- Use **Statistics → Flow Graph** for a diagram you can screenshot.

## 5. HTTP
- Visit `http://neverssl.com` (plain HTTP) or your Python web server.
- Filter: `http`
- Look at: Request line `GET / HTTP/1.1`, Host, User-Agent; response `HTTP/1.1 200 OK`, Content-Type, Content-Length. Right-click → **Follow → TCP Stream** to see the full exchange.

## 6. FTP (plain text)
- Run your Python file server, or `ftp test.rebex.net` (user `demo`, password `password`) from CMD and type `ls` / `get readme.txt`.
- Filter: `ftp || ftp-data`
- Look at: USER and PASS commands sent **in clear text** (a security point for your conclusion), response codes 220/331/230/226, port 21 for control and a separate data connection.

## 7. DHCP
- Commands: `ipconfig /release` then `ipconfig /renew`
- Filter: `dhcp` (older versions: `bootp`)
- Look at: **DORA** = Discover → Offer → Request → ACK, UDP ports 68 → 67, transaction ID, offered IP, lease time, router and DNS options.

## 8. Telnet / Chat traffic (Expt 17)
- Run `chat_server.py` and two `chat_client.py`, then send messages.
- Filter: `tcp.port == 5000`
- Right-click → **Follow → TCP Stream** to read the chat messages in plain text.

## Observation table (fill in from your capture)
| Protocol | Layer | Transport / Port | Filter | Key fields observed |
|---|---|---|---|---|
| ARP | 2 (Data link) | – | `arp` | |
| ICMP | 3 (Network) | – | `icmp` | |
| DNS | 7 | UDP 53 | `dns` | |
| TCP | 4 | – | `tcp` | |
| HTTP | 7 | TCP 80 | `http` | |
| FTP | 7 | TCP 21/20 | `ftp` | |
| DHCP | 7 | UDP 67/68 | `dhcp` | |

## Useful Wireshark features to mention
- **Statistics → Protocol Hierarchy**: share of each protocol in the capture
- **Statistics → Conversations**: who talked to whom
- **Statistics → I/O Graph**: traffic over time
- **Packet details pane**: Frame → Ethernet → IP → TCP/UDP → Application (maps to the OSI/TCP-IP layers)

**Conclusion:** Wireshark shows each protocol's header fields and the order of messages. It also shows that plain-text protocols (HTTP, FTP, Telnet) expose credentials and data, while HTTPS/SSH encrypt them.
