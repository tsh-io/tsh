# TSH Open Web

> 零安装的浏览器网页终端，基于 Node.js 部署。打开网页即可获得完整终端体验——无需下载，无需配置。

**在线体验:** [https://look.tsh.qzz.io/](https://look.tsh.qzz.io/)

---

## 功能特性

### 零安装启动

打开一个网址就能获得完整终端。无需下载客户端，无需安装软件。Chrome 或 Edge 浏览器即可使用。

### 本地文件操作

TSH 使用浏览器原生的 [File System Access API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_Access_API) 直接读写本地文件。所有文件操作都在浏览器端完成——你的数据不会经过服务器。

### 内置文本编辑器

Vim 和 Nano 编辑器直接在终端内运行。用熟悉的快捷键编辑文件，保存直接写入磁盘。没有弹窗，没有独立窗口。

### 本地终端桥接

一行命令即可将网页终端连接到本地真实终端。复制一行命令到 PowerShell（Windows）或 Python（Linux/macOS）中执行，网页终端就能接管本地 CMD/shell——支持原生输出格式和工作目录持久化。

### TSH 脚本语言

轻量级脚本语言，支持变量、条件分支、循环和函数。编写 `.tsh` 自动化脚本，同时兼容网页终端和本地 EXE 版本。

### 插件系统

一行命令从任意 URL 安装插件。插件是纯 JavaScript——无需构建工具，无需 npm 包。内置 CORS 代理，支持从 GitHub、Codeberg、Gist 等任意位置加载。

**内置插件:**

| 插件 | 说明 | 安装地址 |
|------|------|----------|
| `calx` | 数学表达式计算器（支持 `+ - * / % **`、`sin`、`cos`、`sqrt` 等） | `https://codeberg.org/tsh-dev/plugins/raw/branch/main/calx.js` |
| `ck` | 设备/IP/浏览器指纹检测器 | `https://codeberg.org/tsh-dev/plugins/raw/branch/main/ck.js` |

### 隐私优先

- 文件操作 100% 本地完成——不上传服务器
- 本地终端桥接仅监听 `127.0.0.1`
- 每次桥接连接使用唯一随机 Token（防止 CSRF）
- 数据传输不涉及任何第三方服务器

---

## 快速开始

### 本地运行

```bash
git clone https://github.com/tsh-dev/tsh.git
cd tsh/TSH-open-web
node server.js
```

在 Chrome 或 Edge 中打开 `http://localhost:3000/`。

### 自定义端口

```bash
PORT=8080 node server.js
```

### 环境要求

- **Node.js** 18+（使用内置 `fetch` 实现 CORS 代理）
- **Chrome / Edge** 86+（需要 File System Access API）
- 不支持 Firefox 和 Safari

---

## 使用方法

### 基本命令

```bash
# 文件操作
ls                      # 列出目录
cd /path/to/dir         # 切换目录
cat file.txt            # 查看文件内容
touch newfile.txt       # 创建空文件
mkdir newdir            # 创建目录
cp -r srcdir/ dstdir/   # 复制目录（需要 -r）
mv old.txt new.txt      # 移动或重命名
rm file.txt             # 删除文件
rm -r dirname/          # 删除目录

# 管道
echo "hello" | tee log.txt

# 编辑器
vim file.txt            # Vim 编辑器
nano file.txt           # Nano 编辑器

# 插件（内置）
plugin install /plugins/calx.js
calx 2+3*4              # 输出: 14

plugin install /plugins/ck.js
ck                      # 显示所有设备信息

# 从 Codeberg 插件仓库安装
plugin install https://codeberg.org/tsh-dev/plugins/raw/branch/main/calx.js
calx sqrt(144)          # 输出: 12

plugin install https://codeberg.org/tsh-dev/plugins/raw/branch/main/ck.js
ck fp                   # 显示浏览器指纹

# 脚本
tsh script.tsh          # 运行 TSH 脚本
source script.tsh       # 加载执行
```

### 连接本地终端

1. 在网页终端中点击 **Connect Local**
2. 从弹窗中复制 PowerShell 命令
3. 在本地 PowerShell 中粘贴并执行
4. 网页终端现在可以控制你的本地 CMD

### TSH 脚本示例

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

## 插件开发

插件是纯 JavaScript 文件。文件内容就是函数体——不需要函数声明。

```javascript
/* myplugin - 我的第一个 TSH 插件 */
var arg = args.slice(1).join(' ').trim()

if (!arg) {
  return '\x1b[31mmyplugin: 缺少参数\x1b[0m\r\n'
}

return '\x1b[32m你说: ' + arg + '\x1b[0m\r\n'
```

### 参数说明

| 参数 | 类型 | 说明 |
|------|------|------|
| `args` | `string[]` | `args[0]` = 命令名，`args[1]+` = 参数 |
| `stdin` | `string` | 管道输入（无管道时为空） |
| `host` | `object` | TSH 宿主对象（`host.readFile()`、`host.writeFile()` 等） |

### 安装你的插件

```bash
plugin install /plugins/myplugin.js
# 或从任意 URL 安装
plugin install https://codeberg.org/tsh-dev/plugins/raw/branch/main/myplugin.js
```

完整 API 文档请参考 [插件 API 参考](https://docs.tsh.qzz.io/plugins/api.html)。

---

## 与其他程序对比

| 特性 | TSH Open Web | 传统 SSH 网页终端 | Cloud Shell | 本地终端 |
|------|-------------|------------------|-------------|---------|
| **安装** | 无需安装（浏览器即可） | 需配置服务器和客户端 | 需云账号 | 需本地安装 |
| **文件访问** | 本地（File System Access API） | 仅远程 | 云存储 | 本地 |
| **隐私** | 所有操作本地完成 | 数据经过服务器 | 数据在云端 | 本地 |
| **部署** | `node server.js`（一条命令） | 复杂的服务器配置 | 不可自托管 | 不适用 |
| **依赖** | 仅 Node.js 18+ | SSH 服务器、Web 服务器、各种库 | 云服务商账号 | 终端模拟器 |
| **插件系统** | 有（任意 URL，纯 JS） | 很少有 | 无 | 视情况 |
| **脚本** | TSH 脚本语言 | Shell 脚本 | Shell 脚本 | Shell 脚本 |
| **本地桥接** | 一行命令 | 不可用 | 不可用 | 不适用 |
| **成本** | 免费 / 自托管 | 服务器费用 | 云服务费 | 免费 |
| **浏览器支持** | Chrome / Edge 86+ | 任意浏览器 | 任意浏览器 | 不适用 |

### 核心优势

1. **对用户真正零安装** — 只需打开一个网址。不需要 SSH 客户端，不需要云账号，不需要下载软件。

2. **网页终端操作本地文件** — 大多数网页终端只能访问远程文件。TSH 通过浏览器的 File System Access API 直接读写用户本地文件。

3. **一行命令连接本地终端** — 复制粘贴一行命令即可将网页终端连接到本地真实 shell。无需守护进程，无需后台服务，无需配置文件。

4. **从任意位置安装插件** — 从任意 URL 安装插件。内置 CORS 代理自动处理跨域请求。不需要插件商店或包管理器。

5. **隐私设计** — 文件操作不离开浏览器。本地桥接仅监听 localhost。没有第三方服务器看到你的数据。

6. **极简部署** — 一个 Node.js 文件，零 npm 依赖。`node server.js` 即可上线。

---

## 项目结构

```
TSH-open-web/
├── server.js              # Node.js HTTP 服务器（零依赖）
├── package.json           # 包配置（无第三方依赖）
└── public/                # 前端静态文件
    ├── index.html         # 终端主界面
    ├── fm.js              # 文件管理器模块
    ├── tsh-script.js      # TSH 脚本解释器
    ├── tsh.wasm           # WASM 模块
    ├── xterm.min.js       # Xterm.js 终端渲染器
    ├── xterm-addon-fit.min.js
    ├── xterm.min.css
    ├── relay.ps1          # Windows 本地桥接脚本
    ├── relay.py           # Linux/macOS 本地桥接脚本
    └── plugins/
        ├── calx.js        # 计算器插件
        └── ck.js          # 设备检测插件
```

## 工作原理

```
浏览器 (Chrome/Edge)
  ├── Xterm.js → 终端渲染和键盘输入
  ├── File System Access API → 本地文件读写
  ├── TSH 脚本引擎 → .tsh 脚本执行
  ├── 插件沙箱 → new Function() 隔离执行
  └── WebSocket → 127.0.0.1 本地桥接（可选）
                    ↓
              本地 PowerShell/Python
                    ↓
              原生 CMD / Shell
```

Node.js 服务器仅提供静态文件服务和 `/proxy` CORS 代理端点。所有计算在浏览器中完成。

## 文档

完整文档位于 [docs.tsh.qzz.io](https://docs.tsh.qzz.io/)，包括：

- [快速上手](https://docs.tsh.qzz.io/guide/quick-start.html)
- [命令参考](https://docs.tsh.qzz.io/guide/commands.html)
- [文本编辑器](https://docs.tsh.qzz.io/guide/editors.html)
- [本地终端桥接](https://docs.tsh.qzz.io/guide/local-bridge.html)
- [TSH 脚本语言](https://docs.tsh.qzz.io/guide/tsh-script.html)
- [插件开发](https://docs.tsh.qzz.io/plugins/api.html)

## 开源许可

MIT

## 链接

- **在线体验:** [https://look.tsh.qzz.io/](https://look.tsh.qzz.io/)
- **GitHub:** [https://github.com/tsh-dev/tsh](https://github.com/tsh-dev/tsh)
