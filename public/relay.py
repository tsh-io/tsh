# TSH Local Terminal Relay (Linux/macOS Python 3)
# Usage: curl -s https://look.tsh.qzz.io/relay.py | TSH_T=token TSH_P=8765 python3
import sys, os, socket, hashlib, base64, struct, subprocess, select, signal, pty, termios, tty

TOKEN = os.environ.get('TSH_T', '')
PORT  = int(os.environ.get('TSH_P', '0'))

if not TOKEN or not PORT:
    print("Usage: TSH_T=token TSH_P=port python3 relay.py")
    sys.exit(1)

# Create TCP listener on localhost
srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
try:
    srv.bind(('127.0.0.1', PORT))
except OSError:
    print(f"Port {PORT} is in use. Try another port.")
    sys.exit(1)

srv.listen(1)
print(f"TSH relay ready on 127.0.0.1:{PORT}")
print("Waiting for browser connection...")

conn, addr = srv.accept()
print("Connected!")

# Read HTTP upgrade request
request = b''
while b'\r\n\r\n' not in request:
    chunk = conn.recv(4096)
    if not chunk:
        break
    request += chunk

req_str = request.decode('utf-8', errors='replace')

# Parse WebSocket key
ws_key = ''
for line in req_str.split('\r\n'):
    if line.lower().startswith('sec-websocket-key:'):
        ws_key = line.split(':', 1)[1].strip()
        break

# Parse token from URL
token_ok = False
first_line = req_str.split('\r\n')[0]
if f'/?token={TOKEN}' in first_line:
    token_ok = True

if not token_ok:
    conn.sendall(b'HTTP/1.1 403 Forbidden\r\n\r\n')
    conn.close()
    srv.close()
    sys.exit(1)

# Compute accept key
magic = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
accept = base64.b64encode(hashlib.sha1((ws_key + magic).encode()).digest()).decode()

# Send 101 response
conn.sendall(f"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n".encode())

# Spawn shell (with pty for proper terminal behavior)
pid, fd = pty.fork()
if pid == 0:
    # Child: set environment and start shell
    os.environ['TERM'] = 'xterm-256color'
    os.environ['COLORTERM'] = 'truecolor'
    shell = os.environ.get('SHELL', '/bin/bash')
    os.execvp(shell, [shell])
else:
    # Parent: bridge between WebSocket and pty
    import threading

    running = [True]

    def send_frame(data):
        """Send a WebSocket text frame"""
        if not isinstance(data, bytes):
            data = data.encode('utf-8', errors='replace')
        length = len(data)
        frame = bytearray()
        frame.append(0x81)  # FIN + text opcode
        if length < 126:
            frame.append(length)
        elif length < 65536:
            frame.append(126)
            frame.extend(struct.pack('>H', length))
        else:
            frame.append(127)
            frame.extend(struct.pack('>Q', length))
        frame.extend(data)
        try:
            conn.sendall(bytes(frame))
        except:
            running[0] = False

    def read_pty():
        """Read from pty and send to WebSocket"""
        while running[0]:
            try:
                r, _, _ = select.select([fd], [], [], 0.1)
                if r:
                    data = os.read(fd, 4096)
                    if data:
                        send_frame(data)
                    else:
                        break
            except:
                break
        running[0] = False

    def read_ws():
        """Read from WebSocket and write to pty"""
        while running[0]:
            try:
                r, _, _ = select.select([conn], [], [], 0.1)
                if not r:
                    continue
                # Read first 2 bytes (opcode + len)
                hdr = conn.recv(2)
                if len(hdr) < 2:
                    break
                b1, b2 = hdr[0], hdr[1]
                opcode = b1 & 0x0F
                masked = (b2 & 0x80) != 0
                length = b2 & 0x7F

                if length == 126:
                    ext = conn.recv(2)
                    length = struct.unpack('>H', ext)[0]
                elif length == 127:
                    ext = conn.recv(8)
                    length = struct.unpack('>Q', ext)[0]
                    if length > 65536:
                        length = 65536

                mask_key = conn.recv(4) if masked else b''

                data = b''
                while len(data) < length:
                    chunk = conn.recv(length - len(data))
                    if not chunk:
                        break
                    data += chunk

                if masked:
                    data = bytes(b ^ mask_key[i % 4] for i, b in enumerate(data))

                if opcode == 0x08:  # Close
                    break
                if opcode == 0x09:  # Ping
                    pong = bytearray([0x8A, 0x80, 0, 0, 0, 0])
                    try:
                        conn.sendall(bytes(pong))
                    except:
                        break
                    continue
                if opcode == 0x01:  # Text
                    os.write(fd, data)
            except:
                break
        running[0] = False

    # Start threads
    t1 = threading.Thread(target=read_pty, daemon=True)
    t2 = threading.Thread(target=read_ws, daemon=True)
    t1.start()
    t2.start()

    t1.join()
    t2.join()

    # Cleanup
    try:
        os.kill(pid, signal.SIGTERM)
    except:
        pass
    try:
        conn.close()
    except:
        pass
    try:
        srv.close()
    except:
        pass

    print("TSH relay disconnected.")