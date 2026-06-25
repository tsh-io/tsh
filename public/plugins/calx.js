/* calx - TSH Calculator Plugin
 *
 * Usage: calx <expression>
 *   calx 2+3*4           → 14
 *   calx sqrt(144)        → 12
 *   calx sin(PI/2)        → 1
 *   calx "1 + 2 * 3"     → 7
 *
 * Supports: + - * / % ** (), sin cos tan asin acos atan,
 *           sqrt abs log ln ceil floor round min max pow
 *           Constants: PI, E
 */
var expr = args.slice(1).join(' ').trim();
if (!expr) return '\x1b[31mcalx: no expression provided\x1b[0m\r\n';

/* Tokenizer */
var tokens = [];
var i = 0;
while (i < expr.length) {
  var ch = expr[i];
  if (ch === ' ' || ch === '\t') { i++; continue; }
  if (ch >= '0' && ch <= '9' || ch === '.' || (ch === '-' && (tokens.length === 0 || tokens[tokens.length-1].type === 'op' || tokens[tokens.length-1].type === 'lparen'))) {
    var num = '';
    var hasDot = false;
    if (ch === '-') { num += '-'; i++; }
    while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || (expr[i] === '.' && !hasDot))) {
      if (expr[i] === '.') hasDot = true;
      num += expr[i]; i++;
    }
    tokens.push({ type: 'num', val: parseFloat(num) });
    continue;
  }
  if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
    var id = '';
    while (i < expr.length && ((expr[i] >= 'a' && expr[i] <= 'z') || (expr[i] >= 'A' && expr[i] <= 'Z') || expr[i] === '_' || (expr[i] >= '0' && expr[i] <= '9'))) { id += expr[i]; i++; }
    tokens.push({ type: 'id', val: id });
    continue;
  }
  if (ch === '(') { tokens.push({ type: 'lparen' }); i++; continue; }
  if (ch === ')') { tokens.push({ type: 'rparen' }); i++; continue; }
  if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%') {
    if (ch === '*' && i+1 < expr.length && expr[i+1] === '*') { tokens.push({ type: 'op', val: '**', prec: 4 }); i += 2; }
    else { var prec = (ch === '+' || ch === '-') ? 1 : 2; tokens.push({ type: 'op', val: ch, prec: prec }); i++; }
    continue;
  }
  if (ch === '^') { tokens.push({ type: 'op', val: '**', prec: 4 }); i++; continue; }
  return '\x1b[31mcalx: unexpected character \'' + ch + '\'\x1b[0m\r\n';
}
if (tokens.length === 0) return '\x1b[31mcalx: empty expression\x1b[0m\r\n';

/* Constants & Functions */
var constants = { PI: Math.PI, E: Math.E, pi: Math.PI, e: Math.E };
var fns = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, log: Math.log10, ln: Math.log,
  ceil: Math.ceil, floor: Math.floor, round: Math.round,
  min: Math.min, max: Math.max, pow: Math.pow,
  exp: Math.exp, sign: Math.sign, cbrt: Math.cbrt,
  log2: Math.log2, trunc: Math.trunc
};

/* Recursive descent parser */
var pos = 0;
function peek() { return pos < tokens.length ? tokens[pos] : null; }
function eat() { return tokens[pos++]; }

function parseExpr() {
  var left = parseTerm();
  while (peek() && peek().type === 'op' && peek().prec === 1) {
    var op = eat().val;
    var right = parseTerm();
    if (op === '+') left = left + right;
    else left = left - right;
  }
  return left;
}

function parseTerm() {
  var left = parsePower();
  while (peek() && peek().type === 'op' && peek().prec === 2) {
    var op = eat().val;
    var right = parsePower();
    if (op === '*') left = left * right;
    else if (op === '/') { if (right === 0) throw 'division by zero'; left = left / right; }
    else left = left % right;
  }
  return left;
}

function parsePower() {
  var base = parseUnary();
  if (peek() && peek().type === 'op' && peek().val === '**') {
    eat();
    var exp = parsePower(); /* right-associative */
    return Math.pow(base, exp);
  }
  return base;
}

function parseUnary() {
  if (peek() && peek().type === 'op' && peek().val === '-') { eat(); return -parseUnary(); }
  if (peek() && peek().type === 'op' && peek().val === '+') { eat(); return parseUnary(); }
  return parsePrimary();
}

function parsePrimary() {
  var t = peek();
  if (!t) throw 'unexpected end of expression';

  if (t.type === 'num') { eat(); return t.val; }

  if (t.type === 'id') {
    eat();
    /* function call */
    if (peek() && peek().type === 'lparen') {
      eat(); /* ( */
      var fnArgs = [];
      if (peek() && peek().type !== 'rparen') {
        fnArgs.push(parseExpr());
        while (peek() && peek().val === ',') { eat(); fnArgs.push(parseExpr()); }
      }
      if (!peek() || peek().type !== 'rparen') throw 'missing closing parenthesis';
      eat(); /* ) */
      if (!fns[t.val]) throw 'unknown function: ' + t.val;
      return fns[t.val].apply(null, fnArgs);
    }
    /* constant */
    if (constants[t.val] !== undefined) return constants[t.val];
    throw 'unknown variable: ' + t.val;
  }

  if (t.type === 'lparen') {
    eat();
    var val = parseExpr();
    if (!peek() || peek().type !== 'rparen') throw 'missing closing parenthesis';
    eat();
    return val;
  }

  throw 'unexpected token';
}

try {
  var result = parseExpr();
  if (pos < tokens.length) throw 'unexpected token after expression';
  if (typeof result !== 'number' || isNaN(result)) throw 'result is not a number';
  if (!isFinite(result)) return '\x1b[31mcalx: result is infinity\x1b[0m\r\n';
  /* Format: remove trailing zeros */
  var formatted = parseFloat(result.toPrecision(12)).toString();
  return '\x1b[32m' + formatted + '\x1b[0m\r\n';
} catch(e) {
  return '\x1b[31mcalx: ' + e + '\x1b[0m\r\n';
}
