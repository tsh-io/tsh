/* ============================================================
 * TSH File Manager (fm.js) — Minimal TUI File Manager
 * Pure JS, zero dependencies, renders in Xterm.js via ANSI
 * Inspired by Yazi's three-column layout
 * Accesses host shell via window._tsh bridge
 * ============================================================ */
(function() {
  'use strict';

  /* ── Shorthand to host shell ── */
  function H() { return window._tsh; }

  /* ── ANSI / Box Drawing ── */
  var C = {
    CLR: '\x1b[2J\x1b[H', HIDE: '\x1b[?25l', SHOW: '\x1b[?25h',
    RST: '\x1b[0m', BLD: '\x1b[1m', REV: '\x1b[7m',
    BLU: '\x1b[34m', CYN: '\x1b[36m', GRN: '\x1b[32m',
    YLW: '\x1b[33m', RED: '\x1b[31m', MAG: '\x1b[35m', GRY: '\x1b[90m',
    B: { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│',
         td: '┬', tu: '┴', lr: '├', rl: '┤', cr: '┼' }
  };

  /* ── Helpers ── */
  function vlen(s) { return s.replace(/\x1b\[[0-9;]*m/g, '').replace(/[^\x00-\x7F\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/g, ' ').length; }
  function pad(n) { return n > 0 ? ' '.repeat(n) : ''; }
  function trunc(s, max) { return s.length <= max ? s : s.substring(0, max - 1) + '…'; }

  var FM = {
    on: false, cwd: '/', tree: [], files: [], cursor: 0,
    tScroll: 0, fScroll: 0, sel: {}, clip: null,
    prev: [], prevPath: '', imgInfo: null, cw: [0, 0, 0],
    msg: '', mode: 'normal', rnTarget: null, rnInput: '',
    delTargets: [], alive: false,

    /* ═══════════════════════════════════════════════════════
     * Lifecycle
     * ═══════════════════════════════════════════════════════ */
    async start() {
      var h = H();
      if (!h.dirHandle) {
        h.term.writeln(C.RED + 'No directory mounted. Click [Mount Folder] first.' + C.RST);
        h.writePrompt();
        h.fmActive = false; h.fmResolve = null;
        return;
      }
      this.alive = true; this.on = true;
      this.cwd = h.cwd; this.cursor = 0;
      this.tScroll = 0; this.fScroll = 0;
      this.sel = {}; this.clip = null;
      this.prev = []; this.prevPath = ''; this.imgInfo = null;
      this.msg = ''; this.mode = 'normal';
      this.rnTarget = null; this.rnInput = '';
      this.delTargets = [];
      h.term.clear();
      await this._loadTree();
      await this._loadFiles();
      await this._loadPreview();
      this._render();
    },

    stop() {
      this.alive = false; this.on = false;
      this.imgInfo = null; this.mode = 'normal';
      var h = H();
      h.term.writeln('\x1b[90m── FM exited ──\x1b[0m');
      h.writePrompt();
      h.fmActive = false;
      if (h.fmResolve) { var r = h.fmResolve; h.fmResolve = null; r(''); }
    },

    /* ═══════════════════════════════════════════════════════
     * Data Loading
     * ═══════════════════════════════════════════════════════ */
    async _loadTree() {
      var h = H();
      this.tree = [];
      if (!h.dirHandle) return;
      var parts = this.cwd.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '').split('/').filter(Boolean);
      var seen = {};
      this.tree.push({ n: '/', p: '/', d: 0, cur: this.cwd === '/' });
      seen['/'] = true;

      for (var depth = 0; depth <= parts.length; depth++) {
        var parentPath = depth === 0 ? '/' : '/' + parts.slice(0, depth - 1).join('/');
        var dh = depth === 0 ? h.dirHandle : await h.resolvePath(parentPath);
        if (!dh || dh.kind !== 'directory') continue;
        var dirs = [];
        var iter = dh.entries(), next;
        while (!(next = await iter.next()).done) {
          if (next.value[1].kind === 'directory' && !next.value[0].startsWith('.')) {
            var childPath = parentPath === '/' ? '/' + next.value[0] : parentPath + '/' + next.value[0];
            dirs.push({ n: next.value[0], p: childPath });
          }
        }
        dirs.sort(function(a, b) { return a.n.toLowerCase().localeCompare(b.n.toLowerCase()); });
        for (var i = 0; i < dirs.length; i++) {
          if (seen[dirs[i].p]) continue;
          seen[dirs[i].p] = true;
          this.tree.push({ n: dirs[i].n, p: dirs[i].p, d: depth + 1, cur: dirs[i].p === this.cwd });
        }
      }
    },

    async _loadFiles() {
      var h = H();
      this.files = [];
      if (!h.dirHandle) return;
      var dh = await h.resolvePath(this.cwd);
      if (!dh) return;
      var entries = [];
      var iter = dh.entries(), next;
      while (!(next = await iter.next()).done) {
        if (!next.value[0].startsWith('.'))
          entries.push({ n: next.value[0], k: next.value[1].kind });
      }
      entries.sort(function(a, b) {
        if (a.k !== b.k) return a.k === 'directory' ? -1 : 1;
        return a.n.toLowerCase().localeCompare(b.n.toLowerCase());
      });
      this.files = entries;
      if (this.cursor >= this.files.length) this.cursor = Math.max(0, this.files.length - 1);
    },

    async _loadPreview() {
      var h = H();
      this.prev = []; this.prevPath = ''; this.imgInfo = null;
      if (this.cursor < 0 || this.cursor >= this.files.length) return;
      var e = this.files[this.cursor];
      var path = this._fp(e.n);
      this.prevPath = path;

      if (e.k === 'directory') {
        var dh = await h.resolvePath(path);
        if (dh) {
          var cnt = 0, iter = dh.entries(), next;
          while (!(next = await iter.next()).done) cnt++;
          this.prev = [C.BLD + 'Directory' + C.RST, '', cnt + ' items', '', C.GRY + '(Enter or l to open)' + C.RST];
        }
        return;
      }

      var ext = e.n.split('.').pop().toLowerCase();
      var IE = { png:1, jpg:1, jpeg:1, gif:1, bmp:1, svg:1, webp:1, ico:1, tiff:1, avif:1 };
      if (IE[ext]) {
        try {
          var parentH = await h.resolvePath(this.cwd);
          var fh = await parentH.getFileHandle(e.n);
          var file = await fh.getFile();
          var url = URL.createObjectURL(file);
          var info = await new Promise(function(ok) {
            var img = new Image();
            img.onload = function() { ok({ w: img.width, h: img.height }); };
            img.onerror = function() { ok({ w: 0, h: 0 }); };
            img.src = url;
          });
          URL.revokeObjectURL(url);
          this.imgInfo = info;
          this.prev = [
            C.BLD + 'Image' + C.RST, '',
            'Format: ' + ext.toUpperCase(),
            'Size: ' + this._fsize(file.size),
            info.w ? 'Dimensions: ' + info.w + ' x ' + info.h : '',
            '',
            C.GRY + '(Enter to open image in new tab)' + C.RST
          ];
        } catch(_) { this.prev = [C.RED + 'Cannot preview' + C.RST]; }
        return;
      }

      var content = await h.readFile(path);
      if (content === '__TSH_FILE_TOO_LARGE__') {
        this.prev = [C.RED + 'File too large to preview' + C.RST];
        return;
      }
      if (content !== null) {
        var lines = content.split('\n');
        var max = Math.min(lines.length, 500);
        this.prev = [];
        for (var i = 0; i < max; i++) {
          var line = lines[i].replace(/\t/g, '  ');
          if (line.length > 300) line = line.substring(0, 300);
          this.prev.push(line);
        }
        return;
      }
      this.prev = [C.RED + 'Cannot read file' + C.RST];
    },

    /* ═══════════════════════════════════════════════════════
     * Render
     * ═══════════════════════════════════════════════════════ */
    _render() {
      if (!this.alive) return;
      var h = H();
      var w = h.term.cols, rh = h.term.rows;
      if (w < 60) w = 60;

      this.cw[0] = Math.floor((w - 4) * 0.22);
      this.cw[1] = Math.floor((w - 4) * 0.35);
      this.cw[2] = w - 4 - this.cw[0] - this.cw[1];

      var pH = rh - 3; if (pH < 5) pH = 5;
      var cR = pH - 2;
      var B = C.B;

      if (this.cursor < this.fScroll) this.fScroll = this.cursor;
      if (this.cursor >= this.fScroll + cR) this.fScroll = this.cursor - cR + 1;
      if (this.fScroll < 0) this.fScroll = 0;

      var out = C.CLR + C.HIDE;

      out += C.GRY + B.tl + B.h.repeat(this.cw[0]) + B.td + B.h.repeat(this.cw[1]) + B.td + B.h.repeat(this.cw[2]) + B.tr + C.RST + '\r\n';

      out += this._hdr(' Directory Tree', this.cw[0]) + C.GRY + B.v + C.RST;
      out += this._hdr(' ' + trunc(this.cwd, this.cw[1] - 1), this.cw[1]) + C.GRY + B.v + C.RST;
      out += this._hdr(' Preview', this.cw[2]) + '\r\n';

      out += C.GRY + B.lr + B.h.repeat(this.cw[0]) + B.cr + B.h.repeat(this.cw[1]) + B.cr + B.h.repeat(this.cw[2]) + B.rl + C.RST + '\r\n';

      for (var row = 0; row < cR; row++) {
        out += this._treeRow(row) + C.GRY + B.v + C.RST;
        out += this._fileRow(row) + C.GRY + B.v + C.RST;
        out += this._prevRow(row) + '\r\n';
      }

      out += C.GRY + B.bl + B.h.repeat(this.cw[0]) + B.tu + B.h.repeat(this.cw[1]) + B.tu + B.h.repeat(this.cw[2]) + B.br + C.RST + '\r\n';

      out += this._status();
      out += C.SHOW;
      h.term.write(out);
    },

    _hdr(s, w) { return s + pad(Math.max(0, w - vlen(s))); },

    _treeRow(row) {
      var w = this.cw[0];
      var idx = this.tScroll + row;
      if (idx >= this.tree.length) return pad(w);
      var nd = this.tree[idx];
      var indent = '  '.repeat(nd.d);
      var txt = indent + ' ' + nd.n;
      var vis = indent.length + 1 + nd.n.length;
      if (vis > w) { txt = indent + ' ' + trunc(nd.n, w - indent.length - 1); vis = Math.min(vis, w); }
      var line = nd.cur ? C.REV + C.BLU + txt + C.RST : C.BLU + txt + C.RST;
      return line + pad(Math.max(0, w - vis));
    },

    _fileRow(row) {
      var w = this.cw[1];
      var idx = this.fScroll + row;
      if (idx >= this.files.length) return pad(w);
      var e = this.files[idx];
      var isDir = e.k === 'directory';
      var path = this._fp(e.n);
      var sel = this.sel[path];
      var cur = idx === this.cursor;
      var icon = isDir ? '📁 ' : '📄 ';
      var name = e.n + (isDir ? '/' : '');
      var base = icon + name;
      var vis = icon.length + name.length;
      if (vis > w) { name = trunc(e.n + (isDir ? '/' : ''), w - icon.length); base = icon + name; vis = icon.length + name.length; }
      var line;
      if (cur && sel) line = C.REV + C.YLW + base + C.RST;
      else if (cur) line = C.REV + base + C.RST;
      else if (sel) line = C.YLW + base + C.RST;
      else if (isDir) line = C.BLU + base + C.RST;
      else line = base;
      return line + pad(Math.max(0, w - vis));
    },

    _prevRow(row) {
      var w = this.cw[2];
      if (row >= this.prev.length) return pad(w);
      var line = this.prev[row];
      var vis = vlen(line);
      if (vis > w) {
        var plain = line.replace(/\x1b\[[0-9;]*m/g, '');
        line = plain.substring(0, w);
        vis = w;
      }
      return line + pad(Math.max(0, w - vis));
    },

    _status() {
      var h = H();
      var selCount = Object.keys(this.sel).length;
      var left = ' ' + this.files.length + ' items';
      if (selCount > 0) left += ' | ' + selCount + ' selected';
      if (this.clip) left += ' | ' + this.clip.paths.length + ' ' + (this.clip.type === 'cut' ? 'cut' : 'copied');
      var right = '';
      if (this.mode === 'rename') right = ' Rename: ' + this.rnInput + '_ ';
      else if (this.mode === 'delete_confirm') right = ' Delete ' + this.delTargets.length + ' item(s)? [y/N] ';
      else right = ' [hjkl]nav [Spc]sel [d]el [r]en [y]ank [p]aste [e]dit [q]uit ';
      if (this.msg && this.mode === 'normal') left += ' | ' + this.msg;
      var totalVis = vlen(left) + vlen(right);
      var midPad = Math.max(0, h.term.cols - totalVis);
      return C.REV + left + pad(midPad) + right + C.RST;
    },

    /* ═══════════════════════════════════════════════════════
     * Helpers
     * ═══════════════════════════════════════════════════════ */
    _fp(name) { return this.cwd === '/' ? '/' + name : this.cwd + '/' + name; },
    _fsize(b) {
      if (b < 1024) return b + ' B';
      if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
      return (b / 1048576).toFixed(1) + ' MB';
    },

    /* ═══════════════════════════════════════════════════════
     * Keyboard Input
     * ═══════════════════════════════════════════════════════ */
    input(data) {
      if (!this.on) return;

      if (this.mode === 'rename') {
        for (var i = 0; i < data.length; i++) {
          var ch = data[i], code = data.charCodeAt(i);
          if (ch === '\r') { this._doRename(); return; }
          if (ch === '\x1b') { this.mode = 'normal'; this.rnInput = ''; this._render(); return; }
          if (code === 8 || code === 127) { this.rnInput = this.rnInput.slice(0, -1); }
          else if (code >= 32 && code < 127) { this.rnInput += ch; }
          this._render();
        }
        return;
      }

      if (this.mode === 'delete_confirm') {
        var dc = data[0];
        if (dc === 'y' || dc === 'Y') { this._doDelete(); }
        else { this.mode = 'normal'; this.delTargets = []; this.msg = ''; this._render(); }
        return;
      }

      for (var i = 0; i < data.length; i++) {
        var ch = data[i], code = data.charCodeAt(i);

        if (ch === 'q' || ch === 'Q') { this.stop(); return; }
        if (code === 3) { this.stop(); return; }

        if (ch === '\x1b' && data[i + 1] === '[') {
          var seq = data[i + 2]; i += 2;
          if (seq === 'A') { this._move(-1); }
          else if (seq === 'B') { this._move(1); }
          else if (seq === 'C') { this._enter(); }
          else if (seq === 'D') { this._goParent(); }
          else if (seq === 'H') { this._goto(0); }
          else if (seq === 'F') { this._goto(this.files.length - 1); }
          else if (seq === '5' && data[i + 1] === '~') { i++; this._page(-1); }
          else if (seq === '6' && data[i + 1] === '~') { i++; this._page(1); }
          continue;
        }

        if (ch === 'j') { this._move(1); }
        else if (ch === 'k') { this._move(-1); }
        else if (ch === 'h') { this._goParent(); }
        else if (ch === 'l') { this._enter(); }
        else if (ch === 'g') { this._goto(0); }
        else if (ch === 'G') { this._goto(this.files.length - 1); }
        else if (ch === '\r') { this._enter(); }
        else if (ch === ' ') { this._toggleSel(); }
        else if (ch === 'd') { this._askDelete(); }
        else if (ch === 'r') { this._askRename(); }
        else if (ch === 'y') { this._copy(); }
        else if (ch === 'x') { this._cut(); }
        else if (ch === 'p') { this._paste(); }
        else if (ch === 'c') { this._copy(); }
        else if (ch === 'e') { this._editFile(); }
      }
    },

    /* ═══════════════════════════════════════════════════════
     * Navigation
     * ═══════════════════════════════════════════════════════ */
    async _move(dir) {
      var n = this.cursor + dir;
      if (n < 0 || n >= this.files.length) return;
      this.cursor = n;
      await this._loadPreview();
      this._render();
    },

    async _goto(idx) {
      if (idx < 0 || idx >= this.files.length) return;
      this.cursor = idx;
      await this._loadPreview();
      this._render();
    },

    async _page(dir) {
      var h = H();
      var pH = (h.term.rows - 3) - 2;
      if (pH < 1) pH = 1;
      var n = this.cursor + dir * pH;
      if (n < 0) n = 0;
      if (n >= this.files.length) n = this.files.length - 1;
      this.cursor = n;
      await this._loadPreview();
      this._render();
    },

    async _enter() {
      var h = H();
      if (this.cursor < 0 || this.cursor >= this.files.length) return;
      var e = this.files[this.cursor];
      if (e.k === 'directory') {
        this.cwd = this._fp(e.n);
        this.cursor = 0; this.fScroll = 0; this.sel = {};
        if (h.zRecord) h.zRecord(this.cwd);
        await this._loadTree();
        await this._loadFiles();
        await this._loadPreview();
        this._render();
        return;
      }
      var ext = e.n.split('.').pop().toLowerCase();
      var IE = { png:1, jpg:1, jpeg:1, gif:1, bmp:1, svg:1, webp:1, ico:1, tiff:1, avif:1 };
      if (IE[ext]) {
        try {
          var dh = await h.resolvePath(this.cwd);
          var fh = await dh.getFileHandle(e.n);
          var file = await fh.getFile();
          var url = URL.createObjectURL(file);
          window.open(url, '_blank');
          setTimeout(function() { URL.revokeObjectURL(url); }, 60000);
        } catch(_) {}
      }
    },

    async _goParent() {
      if (this.cwd === '/') return;
      var h = H();
      this.cwd = this.cwd.replace(/\/[^/]+$/, '') || '/';
      this.cursor = 0; this.fScroll = 0; this.sel = {};
      if (h.zRecord) h.zRecord(this.cwd);
      await this._loadTree();
      await this._loadFiles();
      await this._loadPreview();
      this._render();
    },

    /* ═══════════════════════════════════════════════════════
     * Selection
     * ═══════════════════════════════════════════════════════ */
    _toggleSel() {
      if (this.cursor < 0 || this.cursor >= this.files.length) return;
      var path = this._fp(this.files[this.cursor].n);
      if (this.sel[path]) delete this.sel[path];
      else this.sel[path] = true;
      this._move(1);
    },

    /* ═══════════════════════════════════════════════════════
     * Delete
     * ═══════════════════════════════════════════════════════ */
    _askDelete() {
      var paths = this._getSelPaths();
      if (paths.length === 0) return;
      this.mode = 'delete_confirm';
      this.delTargets = paths;
      this._render();
    },

    async _doDelete() {
      var h = H();
      var paths = this.delTargets;
      this.mode = 'normal';
      this.msg = 'Deleting...';
      this._render();
      for (var i = 0; i < paths.length; i++) {
        await h.removeEntry(paths[i]);
        delete this.sel[paths[i]];
      }
      h.fsCache.clear();
      this.msg = 'Deleted ' + paths.length + ' item(s)';
      this.delTargets = [];
      await this._loadFiles();
      if (this.cursor >= this.files.length) this.cursor = Math.max(0, this.files.length - 1);
      await this._loadPreview();
      this._render();
      var self = this;
      setTimeout(function() { self.msg = ''; if (self.alive) self._render(); }, 2000);
    },

    /* ═══════════════════════════════════════════════════════
     * Rename
     * ═══════════════════════════════════════════════════════ */
    _askRename() {
      var paths = this._getSelPaths();
      if (paths.length === 0) return;
      this.mode = 'rename';
      this.rnTarget = paths[0];
      this.rnInput = paths[0].split('/').filter(Boolean).pop() || '';
      this._render();
    },

    async _doRename() {
      var h = H();
      var newName = this.rnInput.trim();
      var oldPath = this.rnTarget;
      this.mode = 'normal'; this.rnInput = ''; this.rnTarget = null;
      if (!newName || oldPath === newName) { this._render(); return; }
      var parentPath = oldPath.replace(/\/[^/]+$/, '') || '/';
      var newPath = parentPath === '/' ? '/' + newName : parentPath + '/' + newName;
      this.msg = 'Renaming...';
      this._render();
      var ok = await h.copyFile(oldPath, newPath);
      if (ok) {
        await h.removeEntry(oldPath);
        h.fsCache.clear();
        this.msg = 'Renamed';
      } else {
        this.msg = 'Rename failed';
      }
      await this._loadFiles();
      await this._loadPreview();
      this._render();
      var self = this;
      setTimeout(function() { self.msg = ''; if (self.alive) self._render(); }, 2000);
    },

    /* ═══════════════════════════════════════════════════════
     * Copy / Cut / Paste
     * ═══════════════════════════════════════════════════════ */
    _copy() {
      var paths = this._getSelPaths();
      if (paths.length === 0) return;
      this.clip = { paths: paths.slice(), type: 'copy' };
      this.msg = 'Copied ' + paths.length + ' item(s)';
      this._render();
      var self = this;
      setTimeout(function() { self.msg = ''; if (self.alive) self._render(); }, 2000);
    },

    _cut() {
      var paths = this._getSelPaths();
      if (paths.length === 0) return;
      this.clip = { paths: paths.slice(), type: 'cut' };
      this.msg = 'Cut ' + paths.length + ' item(s)';
      this.sel = {};
      this._render();
      var self = this;
      setTimeout(function() { self.msg = ''; if (self.alive) self._render(); }, 2000);
    },

    async _paste() {
      var h = H();
      if (!this.clip || this.clip.paths.length === 0) return;
      this.msg = 'Pasting...';
      this._render();
      var ok = 0;
      for (var i = 0; i < this.clip.paths.length; i++) {
        var src = this.clip.paths[i];
        var name = src.split('/').filter(Boolean).pop();
        if (!name) continue;
        var dst = this.cwd === '/' ? '/' + name : this.cwd + '/' + name;
        if (await h.copyFile(src, dst)) {
          ok++;
          if (this.clip.type === 'cut') await h.removeEntry(src);
        }
      }
      h.fsCache.clear();
      if (this.clip.type === 'cut') this.clip = null;
      this.msg = 'Pasted ' + ok + '/' + this.clip.paths.length + ' item(s)';
      await this._loadFiles();
      await this._loadPreview();
      this._render();
      var self = this;
      setTimeout(function() { self.msg = ''; if (self.alive) self._render(); }, 2000);
    },

    _getSelPaths() {
      var keys = Object.keys(this.sel);
      if (keys.length > 0) return keys;
      if (this.cursor < 0 || this.cursor >= this.files.length) return [];
      return [this._fp(this.files[this.cursor].n)];
    },

    /* ═══════════════════════════════════════════════════════
     * Edit file in Vim/Nano
     * ═══════════════════════════════════════════════════════ */
    async _editFile() {
      var h = H();
      if (this.cursor < 0 || this.cursor >= this.files.length) return;
      var e = this.files[this.cursor];
      if (e.k === 'directory') return;
      var path = this._fp(e.n);
      this.stop();
      h.term.writeln('');
      var content = await h.readFile(path);
      if (content === '__TSH_FILE_TOO_LARGE__') {
        h.term.writeln('\x1b[31mFile too large to open in editor\x1b[0m');
        h.writePrompt();
        return;
      }
      content = content || '';
      var result = await h.openVim(e.n, content);
      h.term.writeln(result);
      h.writePrompt();
    }
  };

  window.FM = FM;
})();