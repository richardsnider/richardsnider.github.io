// yqd: a tiny yq/jq-like YAML processor in one dependency-free module (used by games/generator).
//   run(src, { input, files, env }) -> array of outputs      parseYaml(text) -> value      toYaml(value) -> text
// the language is a small subset of jq/yq plus real `def`:
//   . .a .a.b .[0] .[1:3] .[] $x .a[expr] "str \(expr)" 1 [..] {a: x, "b": y, (k): z, $v}
//   | , // as $x | + - * / % == != < <= > >= and or |= = if/then/elif/else/end  x?  # comments
//   def f: body;   def f(g; $v): body;   (g is a filter param, $v a value param; defs are lexical and may recurse)
// builtins are in B below; `$files` is every input file keyed by basename, `$ENV` the environment, env(NAME) parses one as YAML.
// limitation: plain JS objects, so integer-like map keys ("1", "2") come out first, ahead of the other keys.

// ---------------------------------------------------------------- YAML (block + flow subset, no anchors/tags/multi-doc)

const scalar = s =>
  /^(~|null|Null|NULL|)$/.test(s) ? null :
  /^(true|True|TRUE)$/.test(s) ? true :
  /^(false|False|FALSE)$/.test(s) ? false :
  /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(s) ? Number(s) : s;

// quoted string starting at s[i] -> [value, index after closing quote]
const quoted = (s, i) => {
  const q = s[i], esc = { n: '\n', t: '\t', r: '\r', 0: '\0' };
  let out = '';
  for (i++; i < s.length; i++) {
    if (s[i] == q) {
      if (q == "'" && s[i + 1] == "'") { out += "'"; i++; continue; }
      return [out, i + 1];
    }
    if (q == '"' && s[i] == '\\') {
      const c = s[++i];
      if (c == 'u') { out += String.fromCharCode(parseInt(s.slice(i + 1, i + 5), 16)); i += 4; }
      else out += esc[c] ?? c;
    } else out += s[i];
  }
  throw new Error(`yaml: unterminated string ${s}`);
};

// flow collection or scalar: {a: 1, b: [x, "y"]}
const flow = s => {
  let i = 0;
  const ws = () => { while (/\s/.test(s[i] ?? '')) i++; };
  const at = c => { ws(); if (i >= s.length) throw new Error(`yaml: unterminated ${s}`); return s[i] == c; };
  const value = stops => {
    ws();
    if (s[i] == '[') {
      const a = []; i++;
      while (!at(']')) { a.push(value(',]')); if (at(',')) i++; }
      i++; return a;
    }
    if (s[i] == '{') {
      const o = {}; i++;
      while (!at('}')) {
        const k = String(value(':,}'));
        o[k] = at(':') ? (i++, value(',}')) : null;
        if (at(',')) i++;
      }
      i++; return o;
    }
    if (s[i] == '"' || s[i] == "'") { const [v, j] = quoted(s, i); i = j; return v; }
    const start = i;
    while (i < s.length && !stops.includes(s[i])) i++;
    return scalar(s.slice(start, i).trim());
  };
  return value('');
};

export const parseYaml = text => {
  const lines = [];
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.trim();
    if (t && t[0] != '#' && t != '---') lines.push({ ind: raw.length - raw.trimStart().length, t });
  }
  let i = 0;
  const isSeq = t => t == '-' || t.startsWith('- ');
  const stripComment = t => t.replace(/\s+#.*$/, '');
  const keyOf = t => { // "key: rest" -> [key, rest] or null
    if (t[0] == '"' || t[0] == "'") {
      const [k, j] = quoted(t, 0), m = t.slice(j).match(/^\s*:(\s+|$)/);
      return m && [k, t.slice(j + m[0].length)];
    }
    const m = !'[{'.includes(t[0]) && t.match(/^(.*?):(\s+|$)/);
    return m && !/\s#/.test(m[1]) ? [m[1], t.slice(m[0].length)] : null;
  };
  const more = ind => { const out = []; while (i < lines.length && lines[i].ind > ind) out.push(lines[i++]); return out; };
  const inline = (t, ind) => { // a value on the same line as its key/dash, plus any more-indented continuation lines
    const rest = more(ind);
    if (/^[|>][-+]?$/.test(t)) {
      const base = rest[0]?.ind ?? 0, body = rest.map(l => ' '.repeat(l.ind - base) + l.t);
      return body.join(t[0] == '|' ? '\n' : ' ') + (t[1] == '-' ? '' : '\n');
    }
    if ('[{'.includes(t[0])) return flow([t, ...rest.map(l => l.t)].join(' '));
    if ('"\''.includes(t[0])) return quoted([t, ...rest.map(l => l.t)].join(' '), 0)[0];
    return scalar([t, ...rest.map(l => l.t)].map(stripComment).join(' '));
  };
  const block = ind => isSeq(lines[i].t) ? seq(ind) : keyOf(lines[i].t) ? map(ind) : inline(lines[i++].t, ind);
  const nested = ind => i < lines.length && (lines[i].ind > ind || lines[i].ind == ind && isSeq(lines[i].t)) ? block(lines[i].ind) : null;
  const map = ind => {
    const o = {};
    while (i < lines.length && lines[i].ind == ind && !isSeq(lines[i].t)) {
      const kv = keyOf(lines[i].t);
      if (!kv) throw new Error(`yaml: expected "key:" at "${lines[i].t}"`);
      i++;
      o[kv[0]] = kv[1] && kv[1][0] != '#' ? inline(kv[1], ind) : nested(ind);
    }
    return o;
  };
  const seq = ind => {
    const a = [];
    while (i < lines.length && lines[i].ind == ind && isSeq(lines[i].t)) {
      const rest = lines[i].t.slice(1).trimStart();
      if (!rest || rest[0] == '#') { i++; a.push(nested(ind + 1)); continue; }
      const ind2 = ind + lines[i].t.length - rest.length;
      lines[i] = { ind: ind2, t: rest }; // "- a: 1" is a map that starts at the column after the dash
      a.push(block(ind2));
    }
    return a;
  };
  if (!lines.length) return null;
  const v = block(lines[0].ind);
  if (i < lines.length) throw new Error(`yaml: unexpected indentation at "${lines[i].t}"`);
  return v;
};

const fmt = v => typeof v != 'string' ? String(v) :
  v == '' || typeof scalar(v) != 'string' || /^[\s\-?:,\[\]{}#&*!|>'"%@`]|\s$|:\s|\s#|:$|\n/.test(v) ? JSON.stringify(v) : v;

export const toYaml = (v, ind = '') => {
  const empty = x => x && typeof x == 'object' && !Object.keys(x).length;
  if (v === null || typeof v != 'object' || empty(v)) return ind + (Array.isArray(v) ? '[]' : empty(v) ? '{}' : fmt(v));
  if (Array.isArray(v)) return v.map(x => ind + '- ' + toYaml(x, ind + '  ').slice(ind.length + 2)).join('\n');
  return Object.entries(v).map(([k, x]) => x && typeof x == 'object' && !empty(x)
    ? `${ind}${fmt(k)}:\n${toYaml(x, ind + '  ')}`
    : `${ind}${fmt(k)}: ${toYaml(x)}`).join('\n');
};

// ---------------------------------------------------------------- lexer

const KEYWORDS = new Set(['def', 'as', 'if', 'then', 'elif', 'else', 'end', 'and', 'or']);

const lex = src => {
  const toks = [];
  const re = /\s+|#[^\n]*|(\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)|\$([A-Za-z_]\w*)|\.([A-Za-z_]\w*)|([A-Za-z_]\w*)|(\|=|\/\/|==|!=|<=|>=|[.|,()[\]{}:;+\-*/%<>=?])/y;
  for (let i = 0; i < src.length;) {
    if (src[i] == '"') { // string: literal chunks and "\(expr)" interpolations
      const parts = [];
      let s = '';
      for (i++; src[i] != '"'; i++) {
        if (i >= src.length) throw new Error('unterminated string');
        if (src[i] != '\\') { s += src[i]; continue; }
        const c = src[++i];
        if (c != '(') { s += { n: '\n', t: '\t', r: '\r' }[c] ?? c; continue; }
        let depth = 1, j = i + 1;
        for (; depth; j++) { // find the matching ), skipping nested strings
          if (j >= src.length) throw new Error('unterminated \\(');
          if (src[j] == '"') { j++; while (src[j] != '"') j += src[j] == '\\' ? 2 : 1; }
          else if (src[j] == '(') depth++;
          else if (src[j] == ')') depth--;
        }
        parts.push(s, parse(src.slice(i + 1, j - 1))); s = ''; i = j - 1;
      }
      parts.push(s); i++;
      toks.push({ t: 'str', parts });
      continue;
    }
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`unexpected "${src.slice(i, i + 10)}"`);
    i = re.lastIndex;
    if (m[1]) toks.push({ t: 'num', v: Number(m[1]) });
    else if (m[2]) toks.push({ t: 'var', v: m[2] });
    else if (m[3]) toks.push({ t: 'field', v: m[3] });
    else if (m[4]) toks.push({ t: KEYWORDS.has(m[4]) ? m[4] : 'ident', v: m[4] });
    else if (m[5]) toks.push({ t: m[5], v: m[5] });
  }
  toks.push({ t: 'eof' });
  return toks;
};

// ---------------------------------------------------------------- parser -> AST of { t: type, ... }

export const parse = src => {
  const toks = lex(src);
  let p = 0;
  const peek = (t, k = 0) => toks[p + k].t == t;
  const eat = t => peek(t) && ++p;
  const expect = t => { if (!eat(t)) throw new Error(`expected "${t}" but got "${toks[p].v ?? toks[p].t}"`); return toks[p - 1]; };

  const pipe = noComma => {
    if (eat('def')) {
      const name = expect('ident').v, params = [];
      if (eat('(')) do params.push(peek('var') ? '$' + toks[p++].v : expect('ident').v); while (eat(';'));
      if (params.length) expect(')');
      expect(':');
      const body = pipe();
      expect(';');
      return { t: 'def', name, params, body, rest: pipe(noComma) };
    }
    const lhs = comma(noComma);
    if (eat('as')) { const name = expect('var').v; expect('|'); return { t: 'as', src: lhs, name, body: pipe(noComma) }; }
    return eat('|') ? { t: 'pipe', a: lhs, b: pipe(noComma) } : lhs;
  };
  const comma = noComma => { let a = alt(); while (!noComma && eat(',')) a = { t: 'comma', a, b: alt() }; return a; };
  const alt = () => { const a = update(); return eat('//') ? { t: 'alt', a, b: alt() } : a; };
  const update = () => {
    const a = or();
    for (const op of ['|=', '=']) if (eat(op)) return { t: 'update', op, a, b: alt() };
    return a;
  };
  const binary = (next, ops) => () => {
    let a = next();
    for (let op; (op = ops.find(o => peek(o)));) { p++; a = { t: 'bin', op, a, b: next() }; }
    return a;
  };
  const postfix = () => {
    let n = primary();
    for (;;) {
      if (peek('field')) n = { t: 'index', target: n, key: { t: 'lit', v: toks[p++].v } };
      else if (peek('.') && peek('[', 1)) p++;
      else if (eat('?')) n = { t: 'try', body: n };
      else if (eat('[')) {
        if (eat(']')) { n = { t: 'iter', target: n }; continue; }
        const from = peek(':') ? null : pipe();
        if (eat(':')) n = { t: 'slice', target: n, from, to: peek(']') ? null : pipe() };
        else n = { t: 'index', target: n, key: from };
        expect(']');
      } else return n;
    }
  };
  const unary = () => eat('-') ? { t: 'bin', op: '-', a: { t: 'lit', v: 0 }, b: postfix() } : postfix();
  const mul = binary(unary, ['*', '/', '%']);
  const add = binary(mul, ['+', '-']);
  const cmp = binary(add, ['==', '!=', '<=', '>=', '<', '>']);
  const and = binary(cmp, ['and']);
  const or = binary(and, ['or']);

  const primary = () => {
    const tok = toks[p++];
    switch (tok.t) {
      case 'num': return { t: 'lit', v: tok.v };
      case 'str': return { t: 'str', parts: tok.parts };
      case 'var': return { t: 'var', name: tok.v };
      case 'field': return { t: 'index', target: { t: 'id' }, key: { t: 'lit', v: tok.v } };
      case '.': return { t: 'id' };
      case '(': { const e = pipe(); expect(')'); return e; }
      case '[': { if (eat(']')) return { t: 'arr' }; const e = pipe(); expect(']'); return { t: 'arr', e }; }
      case '{': {
        const entries = [];
        if (!peek('}')) do {
          const k = toks[p++];
          if (k.t == 'var') { entries.push({ key: { t: 'lit', v: k.v }, value: { t: 'var', name: k.v } }); continue; }
          const key = k.t == '(' ? (() => { const e = pipe(); expect(')'); return e; })()
            : k.t == 'str' ? { t: 'str', parts: k.parts }
            : k.t == 'ident' || KEYWORDS.has(k.t) || k.t == 'num' ? { t: 'lit', v: String(k.v) }
            : (() => { throw new Error(`bad object key "${k.v ?? k.t}"`); })();
          entries.push({ key, value: eat(':') ? pipe(true) : { t: 'index', target: { t: 'id' }, key } });
        } while (eat(','));
        expect('}');
        return { t: 'obj', entries };
      }
      case 'if': {
        const cond = pipe(); expect('then');
        const then = pipe();
        const otherwise = peek('elif') ? (toks[p] = { t: 'if' }, primary()) : eat('else') ? pipe() : null;
        if (!otherwise || toks[p - 1].t != 'end') expect('end');
        return { t: 'if', cond, then, else: otherwise };
      }
      case 'ident': {
        const args = [];
        if (eat('(')) { do args.push(pipe()); while (eat(';')); expect(')'); }
        return { t: 'call', name: tok.v, args };
      }
    }
    throw new Error(`unexpected "${tok.v ?? tok.t}"`);
  };

  const ast = pipe();
  if (!peek('eof')) throw new Error(`unexpected "${toks[p].v ?? toks[p].t}"`);
  return ast;
};

// ---------------------------------------------------------------- values

const type = v => v === null || v === undefined ? 'null' : Array.isArray(v) ? 'array' : typeof v;
const truthy = v => v !== null && v !== false && v !== undefined;
const RANK = ['null', 'boolean', 'number', 'string', 'array', 'object'];
const compare = (a, b) => {
  const ta = type(a), tb = type(b);
  if (ta != tb) return RANK.indexOf(ta) - RANK.indexOf(tb);
  if (ta == 'array') {
    for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = compare(a[i], b[i]); if (c) return c; }
    return a.length - b.length;
  }
  if (ta == 'object') {
    const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
    return compare(ka, kb) || ka.reduce((c, k) => c || compare(a[k], b[k]), 0);
  }
  return a < b ? -1 : a > b ? 1 : 0;
};
const eq = (a, b) => compare(a, b) == 0;
const str = v => typeof v == 'string' ? v : JSON.stringify(v);
const cart = lists => lists.reduce((acc, l) => acc.flatMap(a => l.map(b => [...a, b])), [[]]);
const values = v => Array.isArray(v) ? v : v && typeof v == 'object' ? Object.values(v) : v == null ? [] : fail(`cannot iterate over ${type(v)}`);
const keysOf = v => Array.isArray(v) ? v.map((_, i) => i) : v && typeof v == 'object' ? Object.keys(v) : [];
const fail = msg => { throw new Error(msg); };

const index = (t, k) => {
  if (t == null) return null;
  if (typeof k == 'number' && Array.isArray(t)) return t[k < 0 ? t.length + k : k] ?? null;
  if (typeof k == 'string' && type(t) == 'object') return Object.hasOwn(t, k) ? t[k] : null;
  fail(`cannot index ${type(t)} with ${type(k)}`);
};
const slice = (t, from, to) => {
  if (t == null) return null;
  if (typeof t != 'string' && !Array.isArray(t)) fail(`cannot slice ${type(t)}`);
  const n = i => Math.floor(i < 0 ? Math.max(0, t.length + i) : Math.min(t.length, i));
  return t.slice(n(from ?? 0), n(to ?? t.length));
};
const getpath = (v, path) => path.reduce(index, v);
const setpath = (v, [k, ...rest], x) => {
  if (k === undefined) return x;
  const c = Array.isArray(v) ? [...v] : v == null ? (typeof k == 'number' ? [] : {}) : { ...v };
  c[k] = setpath(c[k] ?? null, rest, x);
  return c;
};
const merge = (a, b) => type(a) == 'object' && type(b) == 'object'
  ? Object.entries(b).reduce((o, [k, v]) => ({ ...o, [k]: merge(o[k], v) }), a) : b;

const ARITH = {
  '+': (a, b) => a == null ? b : b == null ? a : type(a) != type(b) ? fail(`cannot add ${type(a)} and ${type(b)}`)
    : Array.isArray(a) ? [...a, ...b] : type(a) == 'object' ? { ...a, ...b } : a + b,
  '-': (a, b) => Array.isArray(a) ? a.filter(x => !b.some(y => eq(x, y))) : a - b,
  '*': (a, b) => type(a) == 'object' ? merge(a, b) : a * b,
  '/': (a, b) => typeof a == 'string' ? a.split(b) : a / b,
  '%': (a, b) => a % b,
  '==': (a, b) => eq(a, b), '!=': (a, b) => !eq(a, b),
  '<': (a, b) => compare(a, b) < 0, '<=': (a, b) => compare(a, b) <= 0,
  '>': (a, b) => compare(a, b) > 0, '>=': (a, b) => compare(a, b) >= 0,
};

const entries = v => keysOf(v).map(k => ({ key: k, value: v[k] }));
const fromEntries = es => Object.fromEntries(es.map(e => [str(e.key ?? e.name ?? e.k), e.value ?? e.v ?? null]));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------------------------------------------------------------- evaluator: ev(node, input, env) -> array of outputs
// env is a prototype chain: '$name' -> value, 'name/arity' -> { params, body, env } or { value }

const B = { // builtins: (input, argNodes, env) -> outputs
  'empty/0': () => [],
  'error/1': (x, [m], env) => fail(str(ev(m, x, env)[0])),
  'not/0': x => [!truthy(x)],
  'type/0': x => [type(x)],
  'length/0': x => [x == null ? 0 : typeof x == 'number' ? Math.abs(x) : typeof x == 'object' ? keysOf(x).length : x.length],
  'keys/0': x => [keysOf(x)],
  'has/1': (x, [k], env) => ev(k, x, env).map(k => keysOf(x).includes(k)),
  'to_entries/0': x => [entries(x)],
  'from_entries/0': x => [fromEntries(x)],
  'with_entries/1': (x, [f], env) => [fromEntries(entries(x).flatMap(e => ev(f, e, env)))],
  'map/1': (x, [f], env) => [values(x).flatMap(v => ev(f, v, env))],
  'map_values/1': (x, [f], env) => [keysOf(x).reduce((o, k) => { const r = ev(f, x[k], env); return r.length ? setpath(o, [k], r[0]) : o; }, Array.isArray(x) ? [] : {})],
  'select/1': (x, [f], env) => ev(f, x, env).filter(truthy).map(() => x),
  'recurse/0': x => { const out = [], walk = v => { out.push(v); if (v && typeof v == 'object') values(v).forEach(walk); }; walk(x); return out; },
  'range/1': (x, [n], env) => ev(n, x, env).flatMap(n => Array.from({ length: Math.max(0, Math.ceil(n)) }, (_, i) => i)),
  'range/2': (x, [a, b], env) => cart([ev(a, x, env), ev(b, x, env)]).flatMap(([a, b]) => Array.from({ length: Math.max(0, Math.ceil(b - a)) }, (_, i) => a + i)),
  'shuffle/0': x => [shuffle(values(x))],
  'reverse/0': x => [typeof x == 'string' ? [...x].reverse().join('') : [...values(x)].reverse()],
  'sort/0': x => [[...values(x)].sort(compare)],
  'sort_by/1': (x, [f], env) => [[...values(x)].map(v => [ev(f, v, env), v]).sort((a, b) => compare(a[0], b[0])).map(p => p[1])],
  'group_by/1': (x, [f], env) => [Object.values(B['sort_by/1'](x, [f], env)[0].reduce((g, v) => { const k = JSON.stringify(ev(f, v, env)); (g[k] ??= []).push(v); return g; }, {}))],
  'unique/0': x => [B['sort/0'](x)[0].filter((v, i, a) => !i || !eq(v, a[i - 1]))],
  'min/0': x => [B['sort/0'](x)[0][0] ?? null],
  'max/0': x => [B['sort/0'](x)[0].at(-1) ?? null],
  'add/0': x => [values(x).reduce(ARITH['+'], null)],
  'any/0': x => [values(x).some(truthy)],
  'all/0': x => [values(x).every(truthy)],
  'first/0': x => [index(x, 0)],
  'last/0': x => [index(x, -1)],
  'first/1': (x, [f], env) => ev(f, x, env).slice(0, 1),
  'flatten/0': x => [values(x).flat(Infinity)],
  'flatten/1': (x, [d], env) => ev(d, x, env).map(d => values(x).flat(d)),
  'join/1': (x, [s], env) => ev(s, x, env).map(s => values(x).map(v => v == null ? '' : str(v)).join(s)),
  'split/1': (x, [s], env) => ev(s, x, env).map(s => x.split(s)),
  'test/1': (x, [r], env) => ev(r, x, env).map(r => new RegExp(r).test(x)),
  'sub/2': (x, [r, s], env) => cart([ev(r, x, env), ev(s, x, env)]).map(([r, s]) => x.replace(new RegExp(r, 'g'), s)),
  'ascii_downcase/0': x => [x.toLowerCase()],
  'ascii_upcase/0': x => [x.toUpperCase()],
  'tostring/0': x => [str(x)],
  'tonumber/0': x => [Number(x)],
  'to_json/0': x => [JSON.stringify(x)],
  'to_yaml/0': x => [toYaml(x)],
  'from_yaml/0': x => [parseYaml(x)],
  // yq style: env(NAME) parses the variable as YAML, strenv(NAME) keeps it a string; NAME may be bare or an expression
  'env/1': (x, [n], env) => B['strenv/1'](x, [n], env).map(v => v == null ? null : parseYaml(v)),
  'strenv/1': (x, [n], env) => (n.t == 'call' && !n.args.length ? [n.name] : ev(n, x, env)).map(k => env.$ENV[k] ?? null),
};

const paths = (n, x, env) => { // the paths an expression refers to, for |= and =
  switch (n.t) {
    case 'id': return [[]];
    case 'index': return paths(n.target, x, env).flatMap(p => ev(n.key, x, env).map(k => [...p, k]));
    case 'iter': return paths(n.target, x, env).flatMap(p => keysOf(getpath(x, p)).map(k => [...p, k]));
    case 'pipe': return paths(n.a, x, env).flatMap(p => paths(n.b, getpath(x, p), env).map(q => [...p, ...q]));
    case 'comma': return [...paths(n.a, x, env), ...paths(n.b, x, env)];
    case 'if': return ev(n.cond, x, env).flatMap(c => truthy(c) ? paths(n.then, x, env) : n.else ? paths(n.else, x, env) : [[]]);
    case 'call':
      if (n.name == 'select' && n.args.length == 1) return ev(n.args[0], x, env).filter(truthy).map(() => []);
      if (n.name == 'empty' && !n.args.length) return [];
  }
  fail(`not a path expression: ${n.t}${n.name ? ' ' + n.name : ''}`);
};

const ev = (n, x, env) => {
  switch (n.t) {
    case 'id': return [x];
    case 'lit': return [n.v];
    case 'str': return cart(n.parts.map(part => typeof part == 'string' ? [part] : ev(part, x, env).map(str))).map(ps => ps.join(''));
    case 'var': return '$' + n.name in env ? [env['$' + n.name]] : fail(`$${n.name} is not defined`);
    case 'index': return cart([ev(n.target, x, env), ev(n.key, x, env)]).map(([t, k]) => index(t, k));
    case 'slice': return cart([ev(n.target, x, env), n.from ? ev(n.from, x, env) : [null], n.to ? ev(n.to, x, env) : [null]]).map(([t, a, b]) => slice(t, a, b));
    case 'iter': return ev(n.target, x, env).flatMap(values);
    case 'pipe': return ev(n.a, x, env).flatMap(y => ev(n.b, y, env));
    case 'comma': return [...ev(n.a, x, env), ...ev(n.b, x, env)];
    case 'arr': return [n.e ? ev(n.e, x, env) : []];
    case 'try': try { return ev(n.body, x, env); } catch { return []; }
    case 'alt': {
      let r;
      try { r = ev(n.a, x, env).filter(truthy); } catch { r = []; }
      return r.length ? r : ev(n.b, x, env);
    }
    case 'bin':
      if (n.op == 'and') return ev(n.a, x, env).flatMap(a => truthy(a) ? ev(n.b, x, env).map(truthy) : [false]);
      if (n.op == 'or') return ev(n.a, x, env).flatMap(a => truthy(a) ? [true] : ev(n.b, x, env).map(truthy));
      return cart([ev(n.b, x, env), ev(n.a, x, env)]).map(([b, a]) => ARITH[n.op](a, b));
    case 'obj':
      return cart(n.entries.map(e => cart([ev(e.key, x, env), ev(e.value, x, env)])))
        .map(kvs => Object.fromEntries(kvs.map(([k, v]) => [typeof k == 'string' ? k : fail(`object key must be a string, got ${type(k)}`), v])));
    case 'update':
      if (n.op == '|=') return [paths(n.a, x, env).reduce((acc, p) => { const r = ev(n.b, getpath(acc, p), env); return r.length ? setpath(acc, p, r[0]) : acc; }, x)];
      return ev(n.b, x, env).map(v => paths(n.a, x, env).reduce((acc, p) => setpath(acc, p, v), x));
    case 'if': return ev(n.cond, x, env).flatMap(c => truthy(c) ? ev(n.then, x, env) : n.else ? ev(n.else, x, env) : [x]);
    case 'as': return ev(n.src, x, env).flatMap(v => ev(n.body, x, Object.assign(Object.create(env), { ['$' + n.name]: v })));
    case 'def': {
      const scope = Object.create(env);
      scope[`${n.name}/${n.params.length}`] = { params: n.params, body: n.body, env: scope };
      return ev(n.rest, x, scope);
    }
    case 'call': {
      const key = `${n.name}/${n.args.length}`, f = env[key];
      if (!f) return B[key] ? B[key](x, n.args, env) : fail(`${key} is not defined`);
      if ('value' in f) return [f.value];
      const scope = Object.create(f.env), vals = [];
      f.params.forEach((param, i) => param[0] == '$' ? vals.push([param, i]) : scope[`${param}/0`] = { params: [], body: n.args[i], env });
      return cart(vals.map(([, i]) => ev(n.args[i], x, env))).flatMap(vs => {
        const s = Object.create(scope);
        vals.forEach(([param], i) => { s[param] = vs[i]; s[`${param.slice(1)}/0`] = { value: vs[i] }; });
        return ev(f.body, x, s);
      });
    }
  }
  fail(`unknown node ${n.t}`);
};

export const run = (src, { input = null, files = {}, env = {} } = {}) =>
  ev(typeof src == 'string' ? parse(src) : src, input, Object.assign(Object.create(null), { $files: files, $ENV: env }));
