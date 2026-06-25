/* ============================================================
 * TSH Script Language Interpreter (JS Edition)
 * -----------------------------------------------------------
 * Grammar spec (shared with C version):
 *
 *   program    = stmt*
 *   stmt       = if_stmt | for_stmt | while_stmt | fn_def | assign | cmd | break
 *   if_stmt    = "if" "(" cond ")" block ("else" block)?
 *   for_stmt   = "for" ID "in" "(" cmd ")" block
 *   while_stmt = "while" "(" cond ")" block
 *   fn_def     = "fn" ID "(" params? ")" block
 *   fn_call    = ID args
 *   assign     = ID "=" expr
 *   expr       = string | number | cmd_subst | var_ref | expr "+" expr
 *   cmd_subst  = "`" cmd "`"
 *   var_ref    = "$" ID
 *   cond       = "exists" path | expr ("=="|"!="|"-eq"|"-ne"|"-lt"|"-gt") expr | expr
 *   block      = "{" stmt* "}"
 *   args       = expr*
 *   params     = ID ("," ID)*
 *   cmd        = word+   (passed to host shell for execution)
 *   break      = "break"
 *
 * Shared design constraints for C portability:
 *   - No regex in conditions, only simple comparisons
 *   - No closures, no nested functions, no lexical scoping
 *   - Only strings and numbers (no arrays, no objects)
 *   - All execution is synchronous (no async/await in C)
 *   - Variable expansion: $var, no ${var:-default} syntax
 * ============================================================ */

(function() {
  'use strict';

  /* ── Tokenizer ── */
  var TOKEN = {
    WORD: 'WORD', STRING: 'STRING', NUMBER: 'NUMBER',
    LPAREN: '(', RPAREN: ')', LBRACE: '{', RBRACE: '}',
    EQ: '=', DOLLAR: '$', BACKTICK: '`', PLUS: '+',
    EQEQ: '==', NE: '!=', NEWLINE: 'NEWLINE', EOF: 'EOF'
  };

  function tokenize(src) {
    var tokens = [];
    var i = 0, len = src.length;

    while (i < len) {
      var ch = src[i];

      /* whitespace */
      if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }

      /* comments */
      if (ch === '#') { while (i < len && src[i] !== '\n') i++; continue; }

      /* newline */
      if (ch === '\n') { tokens.push({ type: TOKEN.NEWLINE }); i++; continue; }

      /* strings */
      if (ch === '"' || ch === "'") {
        var quote = ch, start = ++i, val = '';
        while (i < len && src[i] !== quote) {
          if (src[i] === '\\' && i + 1 < len) { val += src[i + 1]; i += 2; }
          else { val += src[i]; i++; }
        }
        i++; /* skip closing quote */
        tokens.push({ type: TOKEN.STRING, value: val });
        continue;
      }

      /* backtick command substitution */
      if (ch === '`') {
        var start = ++i, val = '';
        while (i < len && src[i] !== '`') { val += src[i]; i++; }
        i++; /* skip closing backtick */
        tokens.push({ type: TOKEN.BACKTICK, value: val.trim() });
        continue;
      }

      /* two-char operators */
      if (ch === '=' && i + 1 < len && src[i + 1] === '=') { tokens.push({ type: TOKEN.EQEQ }); i += 2; continue; }
      if (ch === '!' && i + 1 < len && src[i + 1] === '=') { tokens.push({ type: TOKEN.NE }); i += 2; continue; }

      /* single-char tokens */
      if (ch === '(') { tokens.push({ type: TOKEN.LPAREN }); i++; continue; }
      if (ch === ')') { tokens.push({ type: TOKEN.RPAREN }); i++; continue; }
      if (ch === '{') { tokens.push({ type: TOKEN.LBRACE }); i++; continue; }
      if (ch === '}') { tokens.push({ type: TOKEN.RBRACE }); i++; continue; }
      if (ch === '=') { tokens.push({ type: TOKEN.EQ }); i++; continue; }
      if (ch === '$') { tokens.push({ type: TOKEN.DOLLAR }); i++; continue; }
      if (ch === '+') { tokens.push({ type: TOKEN.PLUS }); i++; continue; }

      /* numbers */
      if (ch >= '0' && ch <= '9') {
        var start = i;
        while (i < len && src[i] >= '0' && src[i] <= '9') i++;
        tokens.push({ type: TOKEN.NUMBER, value: parseInt(src.substring(start, i)) });
        continue;
      }

      /* words (identifiers, keywords, file paths) */
      if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '-' || ch === '.' || ch === '/' || ch === '*' || ch === '?') {
        var start = i;
        while (i < len && src[i] !== ' ' && src[i] !== '\t' && src[i] !== '\r' && src[i] !== '\n' &&
               src[i] !== '(' && src[i] !== ')' && src[i] !== '{' && src[i] !== '}' &&
               src[i] !== '=' && src[i] !== '"' && src[i] !== "'" && src[i] !== '`' &&
               src[i] !== '$' && src[i] !== '#') i++;
        tokens.push({ type: TOKEN.WORD, value: src.substring(start, i) });
        continue;
      }

      i++;
    }
    tokens.push({ type: TOKEN.EOF });
    return tokens;
  }

  /* ── Parser ── */
  function Parser(tokens) {
    this.tokens = tokens;
    this.pos = 0;
  }

  Parser.prototype.peek = function() { return this.tokens[this.pos]; };
  Parser.prototype.skip = function() { this.pos++; };
  Parser.prototype.eat = function(type) {
    var t = this.tokens[this.pos];
    if (t.type === type) { this.pos++; return t; }
    this.error('Expected ' + type + ', got ' + t.type);
  };
  Parser.prototype.error = function(msg) { throw new Error('Parse error: ' + msg + ' at position ' + this.pos); };

  Parser.prototype.skipNewlines = function() {
    while (this.peek().type === TOKEN.NEWLINE) this.skip();
  };

  Parser.prototype.parseProgram = function() {
    var stmts = [];
    this.skipNewlines();
    while (this.peek().type !== TOKEN.EOF) {
      stmts.push(this.parseStmt());
      this.skipNewlines();
    }
    return { type: 'program', stmts: stmts };
  };

  Parser.prototype.parseStmt = function() {
    var t = this.peek();
    if (t.type === TOKEN.WORD && t.value === 'if') return this.parseIf();
    if (t.type === TOKEN.WORD && t.value === 'for') return this.parseFor();
    if (t.type === TOKEN.WORD && t.value === 'while') return this.parseWhile();
    if (t.type === TOKEN.WORD && t.value === 'fn') return this.parseFnDef();
    if (t.type === TOKEN.WORD && t.value === 'break') { this.skip(); return { type: 'break' }; }

    /* Look ahead: ID = expr  →  assignment */
    if (t.type === TOKEN.WORD && this.tokens[this.pos + 1] && this.tokens[this.pos + 1].type === TOKEN.EQ) {
      return this.parseAssign();
    }

    /* Look ahead: ID ( args )  →  function call */
    if (t.type === TOKEN.WORD && this.tokens[this.pos + 1] && this.tokens[this.pos + 1].type === TOKEN.LPAREN) {
      return this.parseFnCall();
    }

    /* Otherwise: command */
    return this.parseCmd();
  };

  Parser.prototype.parseIf = function() {
    this.eat(TOKEN.WORD); /* 'if' */
    this.eat(TOKEN.LPAREN);
    var cond = this.parseCond();
    this.eat(TOKEN.RPAREN);
    var body = this.parseBlock();
    var elseBody = null;
    this.skipNewlines();
    if (this.peek().type === TOKEN.WORD && this.peek().value === 'else') {
      this.skip();
      elseBody = this.parseBlock();
    }
    return { type: 'if', cond: cond, body: body, elseBody: elseBody };
  };

  Parser.prototype.parseFor = function() {
    this.eat(TOKEN.WORD); /* 'for' */
    var varname = this.eat(TOKEN.WORD).value;
    this.eat(TOKEN.WORD); /* 'in' */
    this.eat(TOKEN.LPAREN);
    var cmd = this.parseCmd();
    this.eat(TOKEN.RPAREN);
    var body = this.parseBlock();
    return { type: 'for', var: varname, cmd: cmd, body: body };
  };

  Parser.prototype.parseWhile = function() {
    this.eat(TOKEN.WORD); /* 'while' */
    this.eat(TOKEN.LPAREN);
    var cond = this.parseCond();
    this.eat(TOKEN.RPAREN);
    var body = this.parseBlock();
    return { type: 'while', cond: cond, body: body };
  };

  Parser.prototype.parseFnDef = function() {
    this.eat(TOKEN.WORD); /* 'fn' */
    var name = this.eat(TOKEN.WORD).value;
    this.eat(TOKEN.LPAREN);
    var params = [];
    while (this.peek().type === TOKEN.WORD) {
      params.push(this.eat(TOKEN.WORD).value);
      if (this.peek().type === TOKEN.RPAREN) break;
      if (this.peek().type === TOKEN.WORD) this.error('Expected "," or ")"');
      this.skip(); /* skip comma or whatever */
    }
    this.eat(TOKEN.RPAREN);
    var body = this.parseBlock();
    return { type: 'fn', name: name, params: params, body: body };
  };

  Parser.prototype.parseFnCall = function() {
    var name = this.eat(TOKEN.WORD).value;
    this.eat(TOKEN.LPAREN);
    var args = [];
    while (this.peek().type !== TOKEN.RPAREN && this.peek().type !== TOKEN.EOF) {
      args.push(this.parseExpr());
      if (this.peek().type === TOKEN.RPAREN) break;
    }
    this.eat(TOKEN.RPAREN);
    return { type: 'call', name: name, args: args };
  };

  Parser.prototype.parseAssign = function() {
    var name = this.eat(TOKEN.WORD).value;
    this.eat(TOKEN.EQ);
    var value = this.parseExpr();
    return { type: 'assign', name: name, value: value };
  };

  Parser.prototype.parseExpr = function() {
    var left = this.parseAtom();
    while (this.peek().type === TOKEN.PLUS) {
      this.skip();
      var right = this.parseAtom();
      left = { type: 'add', left: left, right: right };
    }
    return left;
  };

  Parser.prototype.parseAtom = function() {
    var t = this.peek();
    if (t.type === TOKEN.STRING) { this.skip(); return { type: 'string', value: t.value }; }
    if (t.type === TOKEN.NUMBER) { this.skip(); return { type: 'number', value: t.value }; }
    if (t.type === TOKEN.BACKTICK) { this.skip(); return { type: 'cmd_subst', cmd: t.value }; }
    if (t.type === TOKEN.DOLLAR) {
      this.skip();
      var name = this.eat(TOKEN.WORD).value;
      return { type: 'var_ref', name: name };
    }
    if (t.type === TOKEN.WORD) {
      /* Could be a function call without parens? Or just a bare word.
         For simplicity, treat as string. */
      this.skip();
      return { type: 'string', value: t.value };
    }
    this.error('Unexpected token in expression: ' + t.type);
  };

  Parser.prototype.parseCond = function() {
    /* exists path */
    if (this.peek().type === TOKEN.WORD && this.peek().value === 'exists') {
      this.skip();
      var path = this.parseExpr();
      return { type: 'exists', path: path };
    }

    var left = this.parseExpr();
    var t = this.peek();
    if (t.type === TOKEN.EQEQ) { this.skip(); return { type: 'cmp', op: '==', left: left, right: this.parseExpr() }; }
    if (t.type === TOKEN.NE) { this.skip(); return { type: 'cmp', op: '!=', left: left, right: this.parseExpr() }; }
    if (t.type === TOKEN.WORD && (t.value === '-eq' || t.value === '-ne' || t.value === '-lt' || t.value === '-gt')) {
      var op = t.value; this.skip();
      return { type: 'cmp', op: op, left: left, right: this.parseExpr() };
    }
    /* truthy check */
    return { type: 'truthy', value: left };
  };

  Parser.prototype.parseBlock = function() {
    this.skipNewlines();
    this.eat(TOKEN.LBRACE);
    this.skipNewlines();
    var stmts = [];
    while (this.peek().type !== TOKEN.RBRACE && this.peek().type !== TOKEN.EOF) {
      stmts.push(this.parseStmt());
      this.skipNewlines();
    }
    this.eat(TOKEN.RBRACE);
    return { type: 'block', stmts: stmts };
  };

  Parser.prototype.parseCmd = function() {
    var words = [];
    while (this.peek().type === TOKEN.WORD || this.peek().type === TOKEN.STRING ||
           this.peek().type === TOKEN.NUMBER || this.peek().type === TOKEN.DOLLAR ||
           this.peek().type === TOKEN.BACKTICK) {
      var t = this.peek();
      if (t.type === TOKEN.DOLLAR) {
        this.skip();
        words.push({ type: 'var_ref', name: this.eat(TOKEN.WORD).value });
      } else if (t.type === TOKEN.BACKTICK) {
        this.skip();
        words.push({ type: 'cmd_subst', cmd: t.value });
      } else {
        this.skip();
        words.push({ type: 'string', value: t.value !== undefined ? String(t.value) : '' });
      }
    }
    return { type: 'cmd', words: words };
  };

  /* ── Interpreter ── */
  function Interpreter(host) {
    this.host = host;           /* host shell bridge */
    this.vars = {};             /* global variables */
    this.funcs = {};            /* function definitions */
    this.breakFlag = false;
  }

  Interpreter.prototype.error = function(msg) {
    this.host.term.writeln('\x1b[31mtsh-script: ' + msg + '\x1b[0m');
  };

  Interpreter.prototype.evalExpr = async function(node) {
    switch (node.type) {
      case 'string': return node.value;
      case 'number': return String(node.value);
      case 'var_ref': return this.vars[node.name] !== undefined ? this.vars[node.name] : '';
      case 'cmd_subst': return await this.host.execScriptCmd(node.cmd);
      case 'add': return String(Number(await this.evalExpr(node.left)) + Number(await this.evalExpr(node.right)));
      default: return '';
    }
  };

  Interpreter.prototype.evalCond = async function(node) {
    switch (node.type) {
      case 'exists': {
        var path = await this.evalExpr(node.path);
        var resolved = await this.host.resolvePath(this.host.resolveLocalPath(path));
        return resolved !== null;
      }
      case 'cmp': {
        var left = await this.evalExpr(node.left);
        var right = await this.evalExpr(node.right);
        switch (node.op) {
          case '==': return left === right;
          case '!=': return left !== right;
          case '-eq': return Number(left) === Number(right);
          case '-ne': return Number(left) !== Number(right);
          case '-lt': return Number(left) < Number(right);
          case '-gt': return Number(left) > Number(right);
        }
        return false;
      }
      case 'truthy': {
        var val = await this.evalExpr(node.value);
        return val !== '' && val !== '0' && val !== 'false';
      }
      default: return false;
    }
  };

  Interpreter.prototype.resolveWords = async function(words) {
    var parts = [];
    for (var i = 0; i < words.length; i++) {
      parts.push(await this.evalExpr(words[i]));
    }
    return parts.join(' ');
  };

  Interpreter.prototype.exec = async function(node) {
    if (this.breakFlag) return '';

    switch (node.type) {
      case 'program': {
        var out = '';
        for (var i = 0; i < node.stmts.length; i++) {
          if (this.breakFlag) { this.breakFlag = false; break; }
          out += await this.exec(node.stmts[i]);
        }
        return out;
      }

      case 'block': {
        var out = '';
        for (var i = 0; i < node.stmts.length; i++) {
          if (this.breakFlag) break;
          out += await this.exec(node.stmts[i]);
        }
        return out;
      }

      case 'assign': {
        var val = await this.evalExpr(node.value);
        this.vars[node.name] = val;
        return '';
      }

      case 'cmd': {
        var cmdText = await this.resolveWords(node.words);
        this.host.term.writeln('\x1b[90m+ ' + cmdText + '\x1b[0m');
        return await this.host.execScriptCmd(cmdText);
      }

      case 'if': {
        if (await this.evalCond(node.cond)) {
          return await this.exec(node.body);
        } else if (node.elseBody) {
          return await this.exec(node.elseBody);
        }
        return '';
      }

      case 'for': {
        var out = '';
        var listCmd = await this.resolveWords(node.cmd.words);
        var listOutput = await this.host.execScriptCmd(listCmd);
        var items = listOutput.trim().split(/\s+/);
        for (var i = 0; i < items.length; i++) {
          if (this.breakFlag) { this.breakFlag = false; break; }
          this.vars[node.var] = items[i];
          out += await this.exec(node.body);
        }
        return out;
      }

      case 'while': {
        var out = '';
        var maxIter = 10000; /* safety limit */
        while (await this.evalCond(node.cond) && maxIter-- > 0) {
          if (this.breakFlag) { this.breakFlag = false; break; }
          out += await this.exec(node.body);
        }
        if (maxIter <= 0) this.error('while loop exceeded maximum iterations');
        return out;
      }

      case 'fn': {
        this.funcs[node.name] = node;
        return '';
      }

      case 'call': {
        var fn = this.funcs[node.name];
        if (!fn) { this.error('function not defined: ' + node.name); return ''; }
        var saved = {};
        for (var i = 0; i < fn.params.length; i++) {
          saved[fn.params[i]] = this.vars[fn.params[i]];
          this.vars[fn.params[i]] = i < node.args.length ? await this.evalExpr(node.args[i]) : '';
        }
        var out = await this.exec(fn.body);
        for (var i = 0; i < fn.params.length; i++) {
          if (saved[fn.params[i]] !== undefined) this.vars[fn.params[i]] = saved[fn.params[i]];
          else delete this.vars[fn.params[i]];
        }
        return out;
      }

      case 'break': {
        this.breakFlag = true;
        return '';
      }

      default: return '';
    }
  };

  /* ── Public API ── */
  async function parseAndRun(src, host) {
    var tokens = tokenize(src);
    var parser = new Parser(tokens);
    var ast;
    try {
      ast = parser.parseProgram();
    } catch (e) {
      host.term.writeln('\x1b[31mtsh-script: ' + e.message + '\x1b[0m');
      return '';
    }
    var interp = new Interpreter(host);
    return await interp.exec(ast);
  }

  /* Expose via window._tsh */
  window._TSH_SCRIPT = { parseAndRun: parseAndRun };
})();