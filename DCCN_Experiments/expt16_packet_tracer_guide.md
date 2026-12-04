# Experiment 16 – Network Services in Cisco Packet Tracer

**Aim:** Configure and test a Web (HTTP), FTP, Email (SMTP/POP3), DNS, DHCP and Telnet server in Cisco Packet Tracer.

## 1. Topology

```
                         [2960 Switch]
        ┌────────┬────────┬────┴───┬────────┬────────┬────────┐
     Server0  Server1  Server2  Server3  Router0   PC0  PC1  Laptop0
      DHCP     DNS      Web+FTP  Email   (Telnet)  (DHCP clients)
   10.0.0.1  10.0.0.2  10.0.0.3 10.0.0.4 10.0.0.254
```

| Device | Role | IP address | Mask | Gateway | DNS |
|---|---|---|---|---|---|
| Server0 | DHCP | 10.0.0.1 | 255.0.0.0 | 10.0.0.254 | 10.0.0.2 |
| Server1 | DNS | 10.0.0.2 | 255.0.0.0 | 10.0.0.254 | 10.0.0.2 |
| Server2 | Web (HTTP) + FTP | 10.0.0.3 | 255.0.0.0 | 10.0.0.254 | 10.0.0.2 |
| Server3 | Email (SMTP/POP3) | 10.0.0.4 | 255.0.0.0 | 10.0.0.254 | 10.0.0.2 |
| Router0 (1941) | Telnet server | 10.0.0.254 | 255.0.0.0 | – | – |
| PC0, PC1, Laptop0 | Clients | from DHCP | | | |

## 2. Build the topology
1. Bottom-left panel → **End Devices** → drag 4 × **Server-PT**, 2 × **PC-PT**, 1 × **Laptop-PT**.
2. **Network Devices → Switches** → drag 1 × **2960**.
3. **Network Devices → Routers** → drag 1 × **1941**.
4. **Connections** (lightning icon) → **Copper Straight-Through** → connect every device's FastEthernet0 to a free switch port (router: GigabitEthernet0/0).
5. Rename devices (click device → Config → Display Name) for clarity.

## 3. Static IPs on servers
For each server: click → **Desktop → IP Configuration → Static**, enter the IP, mask, gateway and DNS from the table.

## 4. DHCP server (Server0)
1. Server0 → **Services → DHCP** → Service **On**.
2. Pool name `serverPool`: Default Gateway `10.0.0.254`, DNS Server `10.0.0.2`, Start IP `10.0.0.10`, Subnet Mask `255.0.0.0`, Max users `50` → **Save**.
3. Turn **off** DHCP on all other servers (Services → DHCP → Off).
4. On PC0, PC1, Laptop0: **Desktop → IP Configuration → DHCP**. The status should read *DHCP request successful* and the PC gets 10.0.0.10, .11, …
5. **Verify:** PC → Command Prompt → `ipconfig /all`.

## 5. DNS server (Server1)
1. Server1 → **Services → DNS** → DNS Service **On**.
2. Add A records (Name / Type A / Address → **Add**):
   - `www.dccn.com` → `10.0.0.3`
   - `ftp.dccn.com` → `10.0.0.3`
   - `mail.dccn.com` → `10.0.0.4`
3. **Verify:** PC0 → Command Prompt → `nslookup www.dccn.com` (should return 10.0.0.3).

## 6. Web server (Server2)
1. Server2 → **Services → HTTP** → HTTP **On**, HTTPS **On**.
2. Click **edit** next to `index.html` and change the body, e.g. `<h1>DCCN Expt 16 – Web Server</h1>` → **Save**.
3. **Verify:** PC0 → **Desktop → Web Browser** → URL `http://www.dccn.com` → **Go**. The page appears (this also proves DNS works).

## 7. FTP server (Server2)
1. Server2 → **Services → FTP** → Service **On**.
2. Add a user: Username `student`, Password `1234`, tick **Write, Read, Delete, Rename, List** → **Add**.
3. **Verify** from PC0 → Command Prompt:
   ```
   ftp ftp.dccn.com
   Username: student
   Password: 1234
   ftp> dir
   ftp> get sampleFile.txt      (any file shown in dir)
   ftp> put sampleFile.txt      (upload back)
   ftp> quit
   ```
   To upload your own file: PC0 → Desktop → **Text Editor** → write text → save as `hello.txt` → in ftp: `put hello.txt`.

## 8. Email server (Server3)
1. Server3 → **Services → EMAIL** → SMTP **On**, POP3 **On**.
2. Domain Name: `dccn.com` → **Set**.
3. Add users: `user1` / `1234`, `user2` / `1234` (click **+** after each).
4. PC0 → **Desktop → Email** → configure:
   - Your Name `User One`, Email `user1@dccn.com`
   - Incoming Mail Server `mail.dccn.com`, Outgoing Mail Server `mail.dccn.com`
   - User Name `user1`, Password `1234` → **Save**
5. PC1 → same with `user2@dccn.com`, user `user2`.
6. **Verify:** On PC0 → **Compose** → To `user2@dccn.com`, Subject `Test`, body → **Send**. On PC1 → **Receive**. The message appears.

## 9. Telnet server (Router0)
Router0 → **CLI** (press Enter to skip the setup dialog with `no`):
```
enable
configure terminal
hostname R1
interface gigabitEthernet0/0
 ip address 10.0.0.254 255.0.0.0
 no shutdown
 exit
enable secret cisco
line vty 0 4
 password telnet123
 login
 transport input telnet
 exit
end
write memory
```
**Verify:** PC0 → Command Prompt:
```
telnet 10.0.0.254
Password: telnet123
R1> enable
Password: cisco
R1# show ip interface brief
R1# exit
```

## 10. Observation using Simulation mode
1. Click **Simulation** (bottom-right, next to Realtime).
2. **Edit Filters** → show only HTTP, DNS, DHCP, FTP, SMTP, POP3, TELNET.
3. Repeat any test (e.g. open `www.dccn.com` on PC0) and press **Play / Capture-Forward**.
4. Click a packet envelope to inspect the OSI layers (L7 shows the HTTP GET, L4 shows TCP port 80, etc.).

## 11. Ports summary (for the write-up)
| Service | Protocol | Transport | Port |
|---|---|---|---|
| Web | HTTP / HTTPS | TCP | 80 / 443 |
| FTP | FTP | TCP | 21 (control), 20 (data) |
| Email | SMTP / POP3 | TCP | 25 / 110 |
| DNS | DNS | UDP (TCP for zone transfer) | 53 |
| DHCP | DHCP | UDP | 67 (server), 68 (client) |
| Telnet | Telnet | TCP | 23 |

**Result:** All six services were configured and checked from the client PCs.
