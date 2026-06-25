# TSH Open Web

> A zero-install, browser-based web terminal powered by Node.js. Open your browser, and you're in a full terminal — no downloads, no setup.

**Live Demo:** [https://look.tsh.qzz.io/](https://look.tsh.qzz.io/)

---

## Features

### Zero Installation

Open a URL and get a complete terminal. No client software to download, no packages to install. It just works in Chrome or Edge.

### Local File Operations

TSH uses the browser's native [File System Access API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_Access_API) to read and write files directly on your local machine. All file operations happen in the browser — your data never touches a server.

### Built-in Text Editors

Vim and Nano editors run right inside the terminal. Edit files with familiar keystrokes, save directly to disk. No popups, no separate windows.

### Local Terminal Bridge

Connect the web terminal to your real local shell with a single command. Copy one line into PowerShell (Windows) or Python (Linux/macOS), and the web terminal takes over your local CMD/shell — with native output formatting and working directory persistence.

### TSH Scripting Language

A lightweight scripting language with variables, conditionals, loops, and functions. Write `.tsh` automation scripts that run in both the web terminal and the local EXE version.

### Plugin System

Install plugins from any URL with a single command. Plugins are pure JavaScript — no build tools, no npm packages. The built-in CORS proxy lets you load plugins from GitHub, Codeberg, Gist, or anywhere else.

**Built-in plugins:**

| Plugin | Description | Install URL |
|--------|-------------|-------------|
| `calx` | Math expression calculator (supports `+ - * / % **`, `sin`, `cos`, `sqrt`, etc.) | `https://codeberg.org/tsh-dev/plugins/raw/branch/main/calx.js` |
| `ck` | Device/IP/browser fingerprint detector | `https://codeberg.org/tsh-dev/plugins/raw/branch/main/ck.js` |

### Privacy First

- File operations are 100% local — no server upload
- Local terminal bridge only listens on `127.0.0.1`
- Each bridge connection uses a unique random token (CSRF protection)
- No third-party servers involved in data transmission

---

## Quick Start

### Run Locally

```bash
git clone https://github.com/tsh-io/tsh.git
cd tsh/TSH-open-web
node server.js
```

Open `http://localhost:3000/` in Chrome or Edge.

### Custom Port

```bash
PORT=8080 node server.js
```

### Requirements

- **Node.js** 18+ (uses built-in `fetch` for the CORS proxy)
- **Chrome / Edge** 86+ (requires File System Access API)
- Firefox and Safari are not supported

---

## Usage

### Basic Commands

```bash
# File operations
ls                      # List directory
cd /path/to/dir         # Change directory
cat file.txt            # View file content
touch newfile.txt       # Create empty file
mkdir newdir            # Create directory
cp -r srcdir/ dstdir/   # Copy directory (requires -r)
mv old.txt new.txt      # Move or rename
rm file.txt             # Delete file
rm -r dirname/          # Delete directory

# Pipes
echo "hello" | tee log.txt

# Editors
vim file.txt            # Vim editor
nano file.txt           # Nano editor

# Plugins (built-in)
plugin install /plugins/calx.js
calx 2+3*4              # Output: 14

plugin install /plugins/ck.js
ck                      # Show all device info

# Install from Codeberg plugin registry
plugin install https://codeberg.org/tsh-dev/plugins/raw/branch/main/calx.js
calx sqrt(144)          # Output: 12

plugin install https://codeberg.org/tsh-dev/plugins/raw/branch/main/ck.js
ck fp                   # Show browser fingerprint

# Scripts
tsh script.tsh          # Run TSH script
source script.tsh       # Load and execute
```

### Connect Local Terminal

1. Click **Connect Local** in the web terminal
2. Copy the PowerShell command from the modal
3. Paste and run it in your local PowerShell
4. The web terminal now controls your local CMD

### TSH Script Example

```bash
# demo.tsh
var name = "World"
echo "Hello, ${name}!"

for i in 1 2 3 4 5 {
  echo "Count: ${i}"
}

fn factorial(n) {
  if n <= 1 { return 1 }
  return n * factorial(n - 1)
}

echo "5! = ${factorial(5)}"
```

```bash
tsh demo.tsh
```

---

## Plugin Development

Plugins are plain JavaScript files. The file content is the function body — no function declaration needed.

```javascript
/* myplugin - My first TSH plugin */
var arg = args.slice(1).join(' ').trim()

if (!arg) {
  return '\x1b[31mmyplugin: missing argument\x1b[0m\r\n'
}

return '\x1b[32mYou said: ' + arg + '\x1b[0m\r\n'
```

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `args` | `string[]` | `args[0]` = command name, `args[1]+` = arguments |
| `stdin` | `string` | Piped input (empty if no pipe) |
| `host` | `object` | TSH host bridge (`host.readFile()`, `host.writeFile()`, etc.) |

### Install Your Plugin

```bash
plugin install /plugins/myplugin.js
# or from any URL
plugin install https://codeberg.org/tsh-dev/plugins/raw/branch/main/myplugin.js
```

See the [Plugin API Reference](https://docs.tsh.qzz.io/plugins/api.html) for full documentation.

---

## Comparison

| Feature | TSH Open Web | traditional SSH Web Terminal | Cloud Shell | Local Terminal |
|---------|-------------|------------------------------|-------------|----------------|
| **Installation** | None (browser only) | Server + client setup | Cloud account required | Local install |
| **File Access** | Local (File System Access API) | Remote only | Cloud storage | Local |
| **Privacy** | All operations local | Data passes through server | Data on cloud servers | Local |
| **Deployment** | `node server.js` (one command) | Complex server config | Not self-hosted | N/A |
| **Dependencies** | Node.js 18+ only | SSH server, web server, libraries | Cloud provider account | Terminal emulator |
| **Plugin System** | Yes (any URL, pure JS) | Rare | No | Varies |
| **Scripting** | TSH script language | Shell scripts | Shell scripts | Shell scripts |
| **Local Bridge** | One-line command | Not available | Not available | N/A |
| **Cost** | Free / self-hosted | Server costs | Cloud fees | Free |
| **Browser Support** | Chrome / Edge 86+ | Any browser | Any browser | N/A |

### Key Advantages

1. **Truly zero-install for users** — They just open a URL. No SSH client, no cloud account, no software download.

2. **Local file operations in a web terminal** — Most web terminals only access remote files. TSH reads and writes files on the user's local machine through the browser's File System Access API.

3. **One-line local bridge** — Connect the web terminal to the real local shell with a single copy-paste command. No daemon, no background service, no configuration file.

4. **Plugin from anywhere** — Install plugins from any URL. The built-in CORS proxy handles cross-origin requests automatically. No need for a plugin registry or package manager.

5. **Privacy by design** — File operations never leave the browser. The local bridge only listens on localhost. No third-party servers see your data.

6. **Dead-simple deployment** — One Node.js file, zero npm dependencies. Just `node server.js` and you're live.

---

## Project Structure

```
TSH-open-web/
├── server.js              # Node.js HTTP server (zero dependencies)
├── package.json           # Package config (no third-party deps)
└── public/                # Static frontend files
    ├── index.html         # Main terminal UI
    ├── fm.js              # File manager module
    ├── tsh-script.js      # TSH script interpreter
    ├── tsh.wasm           # WASM module
    ├── xterm.min.js       # Xterm.js terminal renderer
    ├── xterm-addon-fit.min.js
    ├── xterm.min.css
    ├── relay.ps1          # Windows local bridge script
    ├── relay.py           # Linux/macOS local bridge script
    └── plugins/
        ├── calx.js        # Calculator plugin
        └── ck.js          # Device checker plugin
```

## How It Works

```
Browser (Chrome/Edge)
  ├── Xterm.js → Terminal rendering & keyboard input
  ├── File System Access API → Local file read/write
  ├── TSH Script Engine → .tsh script execution
  ├── Plugin Sandbox → new Function() isolated execution
  └── WebSocket → 127.0.0.1 local bridge (optional)
                    ↓
              Local PowerShell/Python
                    ↓
              Native CMD / Shell
```

The Node.js server only serves static files and a `/proxy` endpoint for CORS. All computation happens in the browser.

## Documentation

Full documentation is available at [docs.tsh.qzz.io](https://docs.tsh.qzz.io/), covering:

- [Quick Start](https://docs.tsh.qzz.io/guide/quick-start.html)
- [Command Reference](https://docs.tsh.qzz.io/guide/commands.html)
- [Text Editors](https://docs.tsh.qzz.io/guide/editors.html)
- [Local Terminal Bridge](https://docs.tsh.qzz.io/guide/local-bridge.html)
- [TSH Script Language](https://docs.tsh.qzz.io/guide/tsh-script.html)
- [Plugin Development](https://docs.tsh.qzz.io/plugins/api.html)

## License

[GNU Affero General Public License v3.0](LICENSE)

## Links

- **Live Demo:** [https://look.tsh.qzz.io/](https://look.tsh.qzz.io/)
- **GitHub:** [https://github.com/tsh-dev/tsh](https://github.com/tsh-dev/tsh)
