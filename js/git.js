/* Dojo.git — motor de git simulado, sin DOM: se puede probar con Node.
 *
 * Imita el modelo real de git:
 *   - objetos: blobs (contenido de un archivo) y commits (foto del árbol + padres + mensaje),
 *     identificados por un hash SHA-1. El de los blobs coincide con el de git de verdad.
 *   - refs: ramas y tags, que solo son nombres que apuntan a un commit.
 *   - HEAD: apunta a una rama (o directamente a un commit: HEAD desacoplada).
 *   - índice (staging): la foto que tendrá el próximo commit.
 *   - directorio de trabajo: los archivos que editas.
 * Todo el estado es JSON, así que se puede guardar en localStorage.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./docs.js'));
  else root.GitSim = factory(root.GitDocs);
})(typeof self !== 'undefined' ? self : this, function (DOCS) {
  'use strict';

  const REPO = '/home/estudiante/dojo';
  const enc = new TextEncoder();

  /* ══════════════════════ SHA-1 ══════════════════════ */
  function sha1(str) {
    const bytes = enc.encode(str);
    const ml = bytes.length;
    const total = ((ml + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[ml] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 4, (ml * 8) >>> 0);
    dv.setUint32(total - 8, Math.floor((ml * 8) / 0x100000000));
    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    const w = new Uint32Array(80);
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1) | (x >>> 31); }
      let a = h0, b = h1, c = h2, d = h3, e = h4;
      for (let i = 0; i < 80; i++) {
        let f, k;
        if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
        else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
        else { f = b ^ c ^ d; k = 0xca62c1d6; }
        const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0;
        e = d; d = c; c = ((b << 30) | (b >>> 2)) >>> 0; b = a; a = t;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    return [h0, h1, h2, h3, h4].map(x => x.toString(16).padStart(8, '0')).join('');
  }

  const blobCache = new Map();
  /** Hash de un blob, igual que «git hash-object». */
  function blobId(content) {
    let id = blobCache.get(content);
    if (!id) {
      id = sha1('blob ' + enc.encode(content).length + '\0' + content);
      if (blobCache.size > 2000) blobCache.clear();
      blobCache.set(content, id);
    }
    return id;
  }

  /* ══════════════════════ Salida ══════════════════════ */
  // Una línea es { t: texto, c: clase } o { p: [[texto, clase], ...] } para varios colores.
  const L = (t, c = '') => ({ t, c });
  const P = (...p) => ({ p });

  class GitError extends Error {
    constructor(lines, explain) {
      const ls = lines.map(l => (typeof l === 'string' ? L(l, 'err') : l));
      super(ls.map(l => l.t || '').join('\n'));
      this.lines = ls;
      this.explain = explain;
    }
  }
  const fail = (...lines) => new GitError(lines);
  const failX = (explain, ...lines) => new GitError(lines, explain);

  const short = id => id.slice(0, 7);
  const firstLine = msg => msg.split('\n')[0];
  const union = (...objs) => [...new Set(objs.flatMap(o => Object.keys(o)))].sort();
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const MARKER = /^(<{7}|={7}|>{7})( |$)/m;

  /* ══════════════════════ Estado ══════════════════════ */
  function createState(files = {}) {
    return {
      v: 1,
      initialized: false,
      files: { ...files },              // directorio de trabajo: ruta → texto
      index: {},                        // staging: ruta → id de blob
      objects: {},                      // id → { type: 'blob' | 'commit', ... }
      refs: { heads: {}, tags: {} },
      HEAD: { type: 'ref', name: 'main' },
      reflog: [],                       // { id, msg }, el más reciente primero
      stash: [],
      merge: null,                      // fusión (o revert) a medias con conflictos
      config: { 'user.name': 'Estudiante', 'user.email': 'estudiante@dojo.git' },
      seq: 0,
      clock: 0,
    };
  }
  const clone = s => JSON.parse(JSON.stringify(s));

  function putBlob(s, content) {
    const id = blobId(content);
    if (!s.objects[id]) s.objects[id] = { type: 'blob', content };
    return id;
  }
  const commitOf = (s, id) => (id ? s.objects[id] : null);
  const treeOf = (s, id) => (id ? s.objects[id].tree : {});
  /** Árbol (ruta → id) a mapa de contenidos (ruta → texto). */
  function contents(s, tree) {
    const m = {};
    for (const p in tree) m[p] = s.objects[tree[p]].content;
    return m;
  }
  const headId = s => (s.HEAD.type === 'ref' ? s.refs.heads[s.HEAD.name] || null : s.HEAD.id);
  const branchName = s => (s.HEAD.type === 'ref' ? s.HEAD.name : null);

  function makeCommit(s, tree, parents, message) {
    const time = s.clock = Math.max(s.clock + 1, Math.floor(Date.now() / 1000));
    const author = s.config['user.name'], email = s.config['user.email'];
    const treeId = sha1('tree\n' + Object.keys(tree).sort().map(p => `${tree[p]} ${p}\n`).join(''));
    const id = sha1(
      `commit\ntree ${treeId}\n` + parents.map(p => `parent ${p}\n`).join('') +
      `author ${author} <${email}> ${time}\ncommitter ${author} <${email}> ${time}\n\n${message}\n`
    );
    s.objects[id] = { type: 'commit', tree: { ...tree }, parents, message, author, email, time, seq: ++s.seq };
    return id;
  }

  /** Mueve HEAD (y la rama a la que apunta) y lo apunta en el reflog. */
  function moveHead(s, id, msg) {
    if (s.HEAD.type === 'ref') s.refs.heads[s.HEAD.name] = id;
    else s.HEAD.id = id;
    logHead(s, id, msg);
  }
  function logHead(s, id, msg) {
    s.reflog.unshift({ id, msg });
    if (s.reflog.length > 200) s.reflog.length = 200;
  }

  function ancestors(s, id) {
    const seen = new Set();
    const stack = id ? [id] : [];
    while (stack.length) {
      const c = stack.pop();
      if (seen.has(c)) continue;
      seen.add(c);
      stack.push(...s.objects[c].parents);
    }
    return seen;
  }
  const isAncestor = (s, a, b) => ancestors(s, b).has(a);
  function mergeBase(s, a, b) {
    const A = ancestors(s, a);
    let best = null;
    for (const c of ancestors(s, b)) if (A.has(c) && (!best || s.objects[c].seq > s.objects[best].seq)) best = c;
    return best;
  }

  /* ══════════════════════ Revisiones ══════════════════════ */
  function resolve(s, rev) {
    const unknown = () => failX(
      'Una revisión puede ser un hash (basta con los primeros caracteres), una rama, un tag, HEAD, HEAD~2 (el abuelo), HEAD^2 (el segundo padre) o HEAD@{1} (del reflog).',
      `fatal: argumento ambiguo '${rev}': revisión desconocida o ruta fuera del árbol de trabajo.`);
    const m = /^(.*?)((?:[~^]\d*)*)$/.exec(rev);
    const base = m[1], suffix = m[2];
    let id = null;
    const rl = /^(HEAD|@|)@\{(\d+)\}$/.exec(base);
    if (rl) {
      const e = s.reflog[+rl[2]];
      if (!e) throw fail(`fatal: el log de 'HEAD' solo tiene ${s.reflog.length} entradas`);
      id = e.id;
    } else if (base === 'HEAD' || base === '@') {
      id = headId(s);
    } else if (s.refs.heads[base]) {
      id = s.refs.heads[base];
    } else if (s.refs.tags[base]) {
      id = s.refs.tags[base].target;
    } else if (/^[0-9a-f]{4,40}$/.test(base)) {
      const ms = Object.keys(s.objects).filter(k => k.startsWith(base) && s.objects[k].type === 'commit');
      if (ms.length > 1) throw fail(`error: el id corto ${base} es ambiguo`);
      id = ms[0] || null;
    }
    if (!id) throw unknown();
    for (const [, op, n] of suffix.matchAll(/([~^])(\d*)/g)) {
      const k = n === '' ? 1 : +n;
      if (op === '~') for (let i = 0; i < k && id; i++) id = s.objects[id].parents[0];
      else if (k > 0) id = s.objects[id].parents[k - 1];
      if (!id) throw unknown();
    }
    return id;
  }
  function tryResolve(s, rev) {
    try { return resolve(s, rev); } catch { return null; }
  }

  /* ══════════════════════ Diferencias ══════════════════════ */
  function splitLines(t) {
    if (t == null || t === '') return [];
    const a = t.split('\n');
    if (a[a.length - 1] === '') a.pop();
    return a;
  }

  /** Diferencia línea a línea (LCS). Devuelve operaciones ' ', '-' y '+'. */
  function lineDiff(a, b) {
    const n = a.length, m = b.length;
    let pre = 0;
    while (pre < n && pre < m && a[pre] === b[pre]) pre++;
    let suf = 0;
    while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;
    const A = a.slice(pre, n - suf), B = b.slice(pre, m - suf);
    const N = A.length, M = B.length;
    const dp = [];
    for (let i = 0; i <= N; i++) dp.push(new Uint32Array(M + 1));
    for (let i = N - 1; i >= 0; i--)
      for (let j = M - 1; j >= 0; j--)
        dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const ops = [];
    for (let k = 0; k < pre; k++) ops.push({ t: ' ', a: k, b: k, s: a[k] });
    let i = 0, j = 0;
    while (i < N && j < M) {
      if (A[i] === B[j]) { ops.push({ t: ' ', a: pre + i, b: pre + j, s: A[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ t: '-', a: pre + i, s: A[i] }); i++; }
      else { ops.push({ t: '+', b: pre + j, s: B[j] }); j++; }
    }
    while (i < N) { ops.push({ t: '-', a: pre + i, s: A[i] }); i++; }
    while (j < M) { ops.push({ t: '+', b: pre + j, s: B[j] }); j++; }
    for (let k = 0; k < suf; k++) ops.push({ t: ' ', a: n - suf + k, b: m - suf + k, s: a[n - suf + k] });
    return ops;
  }

  function toHunks(ops, ctx = 3) {
    const idx = [];
    ops.forEach((o, k) => { if (o.t !== ' ') idx.push(k); });
    if (!idx.length) return [];
    const ranges = [];
    let cur = null;
    for (const k of idx) {
      if (cur && k - ctx <= cur[1] + 1) cur[1] = Math.min(ops.length - 1, k + ctx);
      else { cur = [Math.max(0, k - ctx), Math.min(ops.length - 1, k + ctx)]; ranges.push(cur); }
    }
    return ranges.map(([s, e]) => {
      let oldBefore = 0, newBefore = 0;
      for (let k = 0; k < s; k++) { if (ops[k].t !== '+') oldBefore++; if (ops[k].t !== '-') newBefore++; }
      const lines = ops.slice(s, e + 1);
      const oldLen = lines.filter(o => o.t !== '+').length;
      const newLen = lines.filter(o => o.t !== '-').length;
      return { oldStart: oldLen ? oldBefore + 1 : oldBefore, oldLen, newStart: newLen ? newBefore + 1 : newBefore, newLen, lines };
    });
  }

  /** Compara dos mapas ruta → contenido. */
  function diffMaps(A, B, paths) {
    const out = [];
    for (const p of union(A, B)) {
      if (paths && !paths.some(f => matchPath(f, p))) continue;
      const a = p in A ? A[p] : null, b = p in B ? B[p] : null;
      if (a === b) continue;
      const ops = lineDiff(splitLines(a), splitLines(b));
      out.push({
        path: p,
        status: a == null ? 'A' : b == null ? 'D' : 'M',
        oldId: a == null ? null : blobId(a),
        newId: b == null ? null : blobId(b),
        hunks: toHunks(ops),
        adds: ops.filter(o => o.t === '+').length,
        dels: ops.filter(o => o.t === '-').length,
      });
    }
    return out;
  }

  function formatDiff(files) {
    const out = [];
    for (const f of files) {
      out.push(L(`diff --git a/${f.path} b/${f.path}`, 'meta'));
      if (f.status === 'A') out.push(L('new file mode 100644', 'meta'));
      if (f.status === 'D') out.push(L('deleted file mode 100644', 'meta'));
      out.push(L(`index ${f.oldId ? short(f.oldId) : '0000000'}..${f.newId ? short(f.newId) : '0000000'}${f.status === 'M' ? ' 100644' : ''}`, 'meta'));
      out.push(L(f.status === 'A' ? '--- /dev/null' : `--- a/${f.path}`, 'meta'));
      out.push(L(f.status === 'D' ? '+++ /dev/null' : `+++ b/${f.path}`, 'meta'));
      for (const h of f.hunks) {
        out.push(L(`@@ -${h.oldStart},${h.oldLen} +${h.newStart},${h.newLen} @@`, 'hunk'));
        for (const o of h.lines) out.push(L(o.t + o.s, o.t === '+' ? 'add' : o.t === '-' ? 'del' : ''));
      }
    }
    return out;
  }

  function statLines(files) {
    if (!files.length) return [];
    const ins = files.reduce((n, f) => n + f.adds, 0), del = files.reduce((n, f) => n + f.dels, 0);
    const parts = [` ${plural(files.length, 'archivo cambiado', 'archivos cambiados')}`];
    if (ins) parts.push(`${plural(ins, 'inserción(+)', 'inserciones(+)')}`);
    if (del) parts.push(`${plural(del, 'eliminación(-)', 'eliminaciones(-)')}`);
    const out = [L(parts.join(', '))];
    for (const f of files) {
      if (f.status === 'A') out.push(L(` create mode 100644 ${f.path}`, 'dim'));
      if (f.status === 'D') out.push(L(` delete mode 100644 ${f.path}`, 'dim'));
    }
    return out;
  }

  /* ══════════════════════ Fusión a tres bandas ══════════════════════ */
  function matchMap(a, b) {
    const m = new Array(a.length).fill(-1);
    for (const o of lineDiff(a, b)) if (o.t === ' ') m[o.a] = o.b;
    return m;
  }
  const eqArr = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);

  /** Fusiona un archivo: base común, «nuestro» y «suyo». null = el archivo no existe. */
  function merge3(base, ours, theirs, lo, lt) {
    if (ours === theirs) return { content: ours, conflict: false };
    if (ours === base) return { content: theirs, conflict: false };
    if (theirs === base) return { content: ours, conflict: false };
    if (ours == null || theirs == null) return { content: ours ?? theirs, conflict: true, deleted: true };
    const b = splitLines(base ?? ''), o = splitLines(ours), t = splitLines(theirs);
    const mo = matchMap(b, o), mt = matchMap(b, t);
    const out = [];
    let conflict = false, i = 0, oi = 0, ti = 0;
    while (i < b.length || oi < o.length || ti < t.length) {
      if (i < b.length && mo[i] === oi && mt[i] === ti) { out.push(b[i]); i++; oi++; ti++; continue; }
      let j = i;
      while (j < b.length && (mo[j] === -1 || mt[j] === -1)) j++;
      const oe = j < b.length ? mo[j] : o.length, te = j < b.length ? mt[j] : t.length;
      const B = b.slice(i, j), O = o.slice(oi, oe), T = t.slice(ti, te);
      if (eqArr(O, T) || eqArr(T, B)) out.push(...O);
      else if (eqArr(O, B)) out.push(...T);
      else { conflict = true; out.push('<<<<<<< ' + lo, ...O, '=======', ...T, '>>>>>>> ' + lt); }
      i = j; oi = oe; ti = te;
    }
    return { content: out.length ? out.join('\n') + '\n' : '', conflict };
  }

  /** Fusiona tres mapas ruta → contenido. */
  function mergeMaps(base, ours, theirs, lo, lt) {
    const result = {}, conflicts = [], auto = [];
    for (const p of union(base, ours, theirs)) {
      const b = p in base ? base[p] : null, o = p in ours ? ours[p] : null, t = p in theirs ? theirs[p] : null;
      const r = merge3(b, o, t, lo, lt);
      if (r.content != null) result[p] = r.content;
      if (r.conflict) conflicts.push(p);
      else if (o !== b && t !== b && o !== t) auto.push(p);
    }
    return { result, conflicts, auto };
  }

  /* ══════════════════════ Estado de los archivos ══════════════════════ */
  function status(s) {
    const head = treeOf(s, headId(s)), idx = s.index, wd = s.files;
    const conflicts = s.merge ? s.merge.conflicts : [];
    const staged = [], unstaged = [], untracked = [];
    for (const p of union(head, idx)) {
      if (conflicts.includes(p)) continue;
      if (!(p in head)) staged.push({ p, k: 'nuevo' });
      else if (!(p in idx)) staged.push({ p, k: 'borrado' });
      else if (head[p] !== idx[p]) staged.push({ p, k: 'modificado' });
    }
    for (const p of Object.keys(idx).sort()) {
      if (conflicts.includes(p)) continue;
      if (!(p in wd)) unstaged.push({ p, k: 'borrado' });
      else if (blobId(wd[p]) !== idx[p]) unstaged.push({ p, k: 'modificado' });
    }
    for (const p of Object.keys(wd).sort()) if (!(p in idx) && !conflicts.includes(p)) untracked.push(p);
    return { staged, unstaged, untracked, conflicts: [...conflicts] };
  }
  const isDirty = st => st.staged.length > 0 || st.unstaged.length > 0 || st.conflicts.length > 0;

  /** Pone índice y directorio de trabajo como el árbol de un commit (los no seguidos no se tocan). */
  function hardReset(s, id) {
    const tgt = treeOf(s, id);
    for (const p of union(s.index, tgt)) {
      if (p in tgt) { s.index[p] = tgt[p]; s.files[p] = s.objects[tgt[p]].content; }
      else { delete s.index[p]; delete s.files[p]; }
    }
    if (s.merge) for (const p of s.merge.conflicts) if (!(p in tgt)) delete s.files[p];
    s.merge = null;
  }

  /** Cambia el árbol al de otro commit conservando los cambios locales que no choquen (como checkout). */
  function checkoutTree(s, targetId) {
    const cur = treeOf(s, headId(s)), tgt = treeOf(s, targetId);
    const st = status(s);
    const dirty = new Set([...st.staged, ...st.unstaged].map(x => x.p));
    const blocked = [], untracked = [];
    for (const p of union(cur, tgt)) {
      if (cur[p] === tgt[p]) continue;
      if (dirty.has(p)) blocked.push(p);
      else if (!(p in cur) && p in s.files && !(p in s.index) && blobId(s.files[p]) !== tgt[p]) untracked.push(p);
    }
    if (blocked.length) throw failX(
      'Git no cambia de rama si eso machacaría cambios tuyos sin guardar. Haz un commit, descártalos con git restore o guárdalos con git stash.',
      'error: Los cambios locales de los siguientes archivos serían sobrescritos al hacer checkout:',
      ...blocked.map(p => '\t' + p),
      'Por favor, confirma tus cambios o guárdalos en un stash antes de cambiar de rama.', 'Abortando');
    if (untracked.length) throw fail(
      'error: Los siguientes archivos sin seguimiento en el árbol de trabajo serían sobrescritos al hacer checkout:',
      ...untracked.map(p => '\t' + p), 'Por favor, muévelos o bórralos antes de cambiar de rama.', 'Abortando');
    for (const p of union(cur, tgt)) {
      if (cur[p] === tgt[p]) continue;
      if (p in tgt) { s.index[p] = tgt[p]; s.files[p] = s.objects[tgt[p]].content; }
      else { delete s.index[p]; delete s.files[p]; }
    }
    return [...st.staged, ...st.unstaged];
  }

  /* ══════════════════════ Decoraciones (HEAD -> main, tag: v1) ══════════════════════ */
  function refsAt(s, id) {
    const r = [];
    const hb = branchName(s);
    if (s.HEAD.type === 'detached' && s.HEAD.id === id) r.push({ kind: 'head', name: 'HEAD' });
    if (hb && s.refs.heads[hb] === id) r.push({ kind: 'head', name: 'HEAD -> ' + hb, branch: hb });
    for (const b of Object.keys(s.refs.heads).sort()) if (s.refs.heads[b] === id && b !== hb) r.push({ kind: 'branch', name: b });
    for (const t of Object.keys(s.refs.tags).sort()) if (s.refs.tags[t].target === id) r.push({ kind: 'tag', name: 'tag: ' + t });
    return r;
  }
  function decoParts(s, id, cls) {
    const r = refsAt(s, id);
    if (!r.length) return [];
    const parts = [[' (', cls]];
    r.forEach((x, i) => {
      if (i) parts.push([', ', cls]);
      if (x.kind === 'head' && x.branch) parts.push(['HEAD -> ', 'head'], [x.branch, 'branch']);
      else parts.push([x.name, x.kind === 'head' ? 'head' : x.kind]);
    });
    parts.push([')', cls]);
    return parts;
  }

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = n => String(n).padStart(2, '0');
  function tz(d) {
    const off = -d.getTimezoneOffset();
    return (off >= 0 ? '+' : '-') + pad(Math.floor(Math.abs(off) / 60)) + pad(Math.abs(off) % 60);
  }
  function fmtDate(t) {
    const d = new Date(t * 1000);
    return `${DAYS[d.getDay()]} ${MONTHS[d.getMonth()]} ${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${d.getFullYear()} ${tz(d)}`;
  }
  function fmtShortDate(t) {
    const d = new Date(t * 1000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function commitHeader(s, id) {
    const c = s.objects[id];
    const out = [P([`commit ${id}`, 'hash'], ...decoParts(s, id, 'hash'))];
    if (c.parents.length > 1) out.push(L('Merge: ' + c.parents.map(short).join(' ')));
    out.push(L(`Author: ${c.author} <${c.email}>`), L(`Date:   ${fmtDate(c.time)}`), L(''));
    for (const l of c.message.split('\n')) out.push(L('    ' + l));
    return out;
  }

  /* ══════════════════════ Analizador de la línea de órdenes ══════════════════════ */
  function tokenize(line) {
    const toks = [];
    let cur = '', has = false, q = null;
    const push = () => { if (has) { toks.push(cur); cur = ''; has = false; } };
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === q) q = null;
        else if (ch === '\\' && q === '"' && (line[i + 1] === '"' || line[i + 1] === '\\')) cur += line[++i];
        else cur += ch;
        continue;
      }
      if (ch === '"' || ch === "'") { q = ch; has = true; continue; }
      if (/\s/.test(ch)) { push(); continue; }
      if (ch === '&' && line[i + 1] === '&') { push(); toks.push({ op: '&&' }); i++; continue; }
      if (ch === ';') { push(); toks.push({ op: '&&' }); continue; }
      if (ch === '>') { push(); if (line[i + 1] === '>') { toks.push({ op: '>>' }); i++; } else toks.push({ op: '>' }); continue; }
      cur += ch; has = true;
    }
    if (q) throw fail('bash: falta cerrar las comillas ' + q);
    push();
    return toks;
  }

  function parseOpts(args, bools, values, cmd) {
    const o = { _: [] };
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (o['--']) { o.paths.push(a); continue; }
      if (a === '--') { o['--'] = true; o.paths = []; continue; }
      if (a.startsWith('--')) {
        const eq = a.indexOf('=');
        const k = eq > 0 ? a.slice(2, eq) : a.slice(2);
        let v = eq > 0 ? a.slice(eq + 1) : undefined;
        if (values.includes(k)) {
          if (v === undefined) v = args[++i];
          if (v === undefined) throw fail(`error: la opción '${k}' requiere un valor`);
          o[k] = v;
        } else if (bools.includes(k)) o[k] = true;
        else throw unknownOpt(cmd, '--' + k);
      } else if (a.length > 1 && a[0] === '-' && !/^-\d+$/.test(a) && a !== '-') {
        const cs = a.slice(1);
        for (let j = 0; j < cs.length; j++) {
          const k = cs[j];
          if (values.includes(k)) {
            o[k] = cs.slice(j + 1) || args[++i];
            if (o[k] === undefined) throw fail(`error: la opción '${k}' requiere un valor`);
            break;
          } else if (bools.includes(k)) o[k] = true;
          else throw unknownOpt(cmd, '-' + k);
        }
      } else o._.push(a);
    }
    return o;
  }
  function unknownOpt(cmd, opt) {
    return failX(`Escribe git ${cmd} -h para ver las opciones que entiende el simulador.`,
      `error: opción desconocida '${opt.replace(/^-+/, '')}'`, `uso: ${(DOCS.git[cmd] || { usage: ['git ' + cmd] }).usage[0]}`);
  }

  function matchPath(spec, p) {
    if (spec === '.' || spec === '*' || spec === p) return true;
    if (spec.includes('*') || spec.includes('?')) {
      const re = new RegExp('^' + spec.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
      return re.test(p);
    }
    return false;
  }
  function validFileName(name) {
    if (!name || name === '.git' || name.startsWith('.git/')) throw fail(`bash: ${name}: nombre de archivo no permitido aquí`);
    if (name.includes('/')) throw fail('bash: en este dojo no hay carpetas: usa un nombre sin «/»');
    return name;
  }
  function validBranchName(name) {
    if (!name || /[\s~^:?*[\\]|\.\.|^[-.]|\/$|\.lock$|@\{/.test(name) || name === 'HEAD')
      throw fail(`fatal: '${name}' no es un nombre de rama válido`);
    return name;
  }

  function levenshtein(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  const GIT_CMDS = () => [...Object.keys(DOCS.git), ...Object.keys(DOCS.soon)];
  function closest(word, list) {
    let best = null, bd = 3;
    for (const w of list) { const d = levenshtein(word, w); if (d < bd) { bd = d; best = w; } }
    return best;
  }

  /* ══════════════════════ Comandos de shell ══════════════════════ */
  const SHELL = {
    ls(s, args, res) {
      const all = args.includes('-a') || args.includes('-la') || args.includes('-al');
      const names = Object.keys(s.files).sort();
      if (all) names.unshift('.', '..', ...(s.initialized ? ['.git'] : []));
      if (!names.length) return;
      res.out.push(P(...names.flatMap((n, i) => [[n, n.startsWith('.') ? 'dir' : 'file'], [i < names.length - 1 ? '  ' : '', '']])));
      if (all && s.initialized) res.explain.push('.git es la carpeta donde vive el repositorio: objetos, ramas, HEAD, el índice... Si la borras, pierdes todo el historial (pero no tus archivos).');
    },
    cat(s, args, res) {
      if (!args.length) throw fail('cat: falta un archivo');
      for (const f of args) {
        if (f === '.git') throw fail('cat: .git: Es un directorio');
        if (!(f in s.files)) throw fail(`cat: ${f}: No existe el archivo o el directorio`);
        for (const l of splitLines(s.files[f])) res.out.push(L(l, MARKER.test(l) ? 'warn' : ''));
      }
    },
    echo(s, args, res, redir) {
      const text = args.filter(a => a !== '-e' && a !== '-n').join(' ');
      if (!redir) { res.out.push(L(text)); return; }
      const f = validFileName(redir.file);
      s.files[f] = (redir.op === '>>' ? (s.files[f] ?? '') : '') + text + '\n';
      res.explain.push(redir.op === '>>'
        ? `Has añadido una línea al final de ${f}. Para git es un cambio en el directorio de trabajo: aún no está en staging.`
        : `Has escrito ${f} desde cero. Si ya existía, su contenido anterior se ha sustituido.`);
    },
    touch(s, args) {
      if (!args.length) throw fail('touch: falta un archivo');
      for (const f of args) { validFileName(f); if (!(f in s.files)) s.files[f] = ''; }
    },
    rm(s, args, res) {
      const files = args.filter(a => !a.startsWith('-'));
      if (!files.length) throw fail('rm: falta un operando');
      for (const f of files) {
        if (f === '.git') {
          if (!args.some(a => /^-\w*r/.test(a))) throw fail('rm: no se puede borrar \'.git\': Es un directorio');
          throw failX('Aquí no te dejamos: borrar .git elimina todo el historial del repositorio. Si quieres empezar de cero, usa el botón «Reiniciar».',
            'rm: operación bloqueada por el dojo 🥋');
        }
        if (!(f in s.files)) throw fail(`rm: no se puede borrar '${f}': No existe el archivo o el directorio`);
      }
      for (const f of files) delete s.files[f];
      if (s.initialized && files.some(f => f in s.index))
        res.explain.push('Has borrado el archivo del disco, pero git aún lo tiene en staging. git status lo mostrará como «borrado»; con git add o git rm confirmas el borrado, con git restore lo recuperas.');
    },
    mv(s, args) {
      const [a, b] = args;
      if (!a || !b) throw fail('mv: falta el archivo de destino');
      if (!(a in s.files)) throw fail(`mv: no se puede efectuar 'stat' sobre '${a}': No existe el archivo o el directorio`);
      validFileName(b);
      s.files[b] = s.files[a];
      delete s.files[a];
    },
    pwd(s, args, res) { res.out.push(L(REPO)); },
    clear(s, args, res) { res.actions.push({ type: 'clear' }); },
    edit(s, args, res) {
      const f = args[0];
      if (!f) throw fail('edit: falta un archivo. Ejemplo: edit quijote.txt');
      validFileName(f);
      res.actions.push({ type: 'edit', path: f });
    },
    whoami(s, args, res) { res.out.push(L('estudiante')); },
    help(s, args, res) { helpAll(res); },
  };
  SHELL.nano = SHELL.vim = SHELL.vi = SHELL.code = SHELL.edit;
  SHELL.ayuda = SHELL.help;
  SHELL.dir = SHELL.ls;
  SHELL.type = SHELL.cat;

  function helpAll(res) {
    res.out.push(L('Comandos de git disponibles (escribe git help <comando> para ver detalles):', 'meta'));
    for (const g of DOCS.groups) {
      res.out.push(L(''), L(g.name, 'hunk'));
      for (const c of g.cmds) res.out.push(P(['   ' + c.padEnd(10), 'branch'], [DOCS.git[c].what.split('. ')[0].replace(/\.$/, ''), '']));
    }
    res.out.push(L(''), L('Próximamente', 'hunk'));
    res.out.push(L('   ' + Object.keys(DOCS.soon).join(', '), 'dim'));
    res.out.push(L(''), L('Comandos de la consola', 'hunk'));
    for (const [c, d] of Object.entries(DOCS.shell)) res.out.push(P(['   ' + c.padEnd(10), 'file'], [d, '']));
  }
  function helpCmd(cmd, res) {
    const d = DOCS.git[cmd];
    if (!d) {
      if (DOCS.soon[cmd]) { res.out.push(L(`git ${cmd}: ${DOCS.soon[cmd]} Llegará en una próxima versión de Dojo.git.`, 'warn')); return; }
      throw fail(`No hay entrada de ayuda para ${cmd}`);
    }
    res.out.push(L('git ' + cmd, 'meta'), L(d.what), L(''), L('Uso:', 'hunk'));
    for (const u of d.usage) res.out.push(L('   ' + u));
  }

  /* ══════════════════════ Comandos de git ══════════════════════ */
  function needRepo(s) {
    if (!s.initialized) throw failX(
      'Todavía no hay repositorio en esta carpeta. Créalo con git init.',
      'fatal: no es un repositorio git (ni ninguno de los directorios superiores): .git');
  }
  function needCommit(s, what = 'HEAD') {
    if (!headId(s)) throw failX(
      'Aún no hay ningún commit: la rama existe de nombre, pero no apunta a nada. Haz tu primer commit.',
      `fatal: argumento ambiguo '${what}': revisión desconocida o ruta fuera del árbol de trabajo.`);
  }
  function noMergeInProgress(s, cmd) {
    if (s.merge) throw failX(
      'Tienes una fusión a medias. Resuelve los conflictos (edit, git add y git commit) o cancélala con git merge --abort.',
      `error: ${cmd} no es posible porque tienes archivos sin fusionar.`,
      'ayuda: Corrígelos en el árbol de trabajo y entonces usa \'git add/rm <archivo>\'',
      'fatal: saliendo por un conflicto no resuelto.');
  }
  /** Expande «.», «*.txt» y rutas concretas contra un conjunto de rutas conocidas. */
  function expandPaths(specs, known, what = 'archivo') {
    const out = new Set();
    for (const spec of specs) {
      const m = known.filter(p => matchPath(spec, p));
      if (!m.length && spec !== '.') throw fail(`fatal: ruta especificada '${spec}' no concordó con ningún ${what}`);
      m.forEach(p => out.add(p));
    }
    return [...out].sort();
  }

  const GIT = {};

  GIT.init = (s, args, res) => {
    const o = parseOpts(args, ['q', 'quiet'], ['b', 'initial-branch'], 'init');
    if (s.initialized) {
      res.out.push(L(`Reinicializado el repositorio Git existente en ${REPO}/.git/`));
      res.explain.push('El repositorio ya existía: git init no borra nada, así que repetirlo es inofensivo.');
      return;
    }
    s.initialized = true;
    s.HEAD = { type: 'ref', name: validBranchName(o.b || o['initial-branch'] || 'main') };
    res.out.push(L(`Inicializado repositorio Git vacío en ${REPO}/.git/`));
    res.explain.push(`Se ha creado la carpeta oculta .git. HEAD apunta a la rama ${s.HEAD.name}, pero la rama aún no existe de verdad: nacerá con tu primer commit. Tus archivos siguen igual, todavía «sin seguimiento».`);
  };

  GIT.config = (s, args, res) => {
    const o = parseOpts(args, ['global', 'local', 'list', 'l', 'unset'], [], 'config');
    if (o.list || o.l) {
      for (const [k, v] of Object.entries(s.config)) res.out.push(L(`${k}=${v}`));
      return;
    }
    const [k, ...rest] = o._;
    if (!k) throw fail('uso: git config <clave> [<valor>]');
    if (!/^[a-z][\w-]*\.[\w.-]+$/i.test(k)) throw fail(`error: clave no contiene una sección: ${k}`);
    if (o.unset) { delete s.config[k]; return; }
    if (!rest.length) {
      if (!(k in s.config)) throw new GitError([]);
      res.out.push(L(s.config[k]));
      return;
    }
    s.config[k] = rest.join(' ');
    if (k === 'user.name' || k === 'user.email')
      res.explain.push(`A partir de ahora tus commits llevarán ${k === 'user.name' ? 'el nombre' : 'el correo'} «${s.config[k]}». Los commits anteriores no cambian: ya son fotos cerradas.`);
  };

  GIT.status = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['s', 'short', 'b', 'branch', 'long'], [], 'status');
    const st = status(s);
    if (o.s || o.short) {
      if (o.b || o.branch) res.out.push(L('## ' + (branchName(s) || 'HEAD (sin rama)'), 'branch'));
      const rows = new Map();
      for (const p of st.conflicts) rows.set(p, ['UU', '']);
      for (const x of st.staged) rows.set(x.p, [{ nuevo: 'A', modificado: 'M', borrado: 'D' }[x.k], ' ']);
      for (const x of st.unstaged) { const r = rows.get(x.p) || [' ', ' ']; r[1] = x.k === 'borrado' ? 'D' : 'M'; rows.set(x.p, r); }
      for (const p of st.untracked) rows.set(p, ['??', '']);
      for (const [p, [a, b]] of [...rows].sort((x, y) => x[0].localeCompare(y[0]))) {
        if (a === '??') res.out.push(P(['??', 'del'], [' ' + p, '']));
        else if (a === 'UU') res.out.push(P(['UU', 'del'], [' ' + p, '']));
        else res.out.push(P([a, 'add'], [b, 'del'], [' ' + p, '']));
      }
      res.explain.push('Formato corto: la primera columna es staging (verde) y la segunda el directorio de trabajo (rojo). ?? = sin seguimiento, A = nuevo, M = modificado, D = borrado, UU = conflicto.');
      return;
    }
    const b = branchName(s);
    res.out.push(b ? L('En la rama ' + b) : L(`HEAD desacoplada en ${short(s.HEAD.id)}`, 'del'));
    if (!headId(s)) res.out.push(L(''), L('No hay commits todavía'));
    if (s.merge) {
      const kind = s.merge.kind === 'revert' ? 'revirtiendo' : 'fusionando';
      res.out.push(L(''));
      if (st.conflicts.length) {
        res.out.push(L(`Tienes rutas no fusionadas (${kind}).`),
          L('  (arregla los conflictos y ejecuta "git commit")', 'dim'),
          L(`  (usa "git ${s.merge.kind === 'revert' ? 'revert' : 'merge'} --abort" para abortar)`, 'dim'));
      } else {
        res.out.push(L('Todos los conflictos resueltos pero sigues ' + kind + '.'), L('  (usa "git commit" para terminar)', 'dim'));
      }
    }
    const section = (title, hints, rows, cls) => {
      res.out.push(L(''), L(title));
      for (const h of hints) res.out.push(L(h, 'dim'));
      for (const r of rows) res.out.push(L('\t' + r, cls));
    };
    const lab = x => (x.k === 'nuevo' ? 'nuevos archivos:' : x.k === 'borrado' ? 'borrados:' : 'modificados:').padEnd(18) + x.p;
    if (st.staged.length) section('Cambios a ser confirmados:', ['  (usa "git restore --staged <archivo>..." para sacar del área de stage)'], st.staged.map(lab), 'add');
    if (st.conflicts.length) section('Rutas no fusionadas:', ['  (usa "git add <archivo>..." para marcar una resolución)'], st.conflicts.map(p => 'ambos modificados:'.padEnd(18) + p), 'del');
    if (st.unstaged.length) section('Cambios no rastreados para el commit:', [
      '  (usa "git add <archivo>..." para actualizar lo que será confirmado)',
      '  (usa "git restore <archivo>..." para descartar los cambios en el directorio de trabajo)'], st.unstaged.map(lab), 'del');
    if (st.untracked.length) section('Archivos sin seguimiento:', ['  (usa "git add <archivo>..." para incluirlo a lo que será confirmado)'], st.untracked, 'del');
    res.out.push(L(''));
    if (st.staged.length) {
      res.explain.push('Lo verde está en staging: entrará en el próximo commit. Lo rojo son cambios que git ve pero que aún no has añadido.');
    } else if (st.unstaged.length) {
      res.out.push(L('sin cambios agregados al commit (usa "git add" y/o "git commit -a")'));
      res.explain.push('Hay cambios en el directorio de trabajo, pero staging está vacío: un commit ahora no tendría nada nuevo. Usa git add para preparar lo que quieras guardar.');
    } else if (st.untracked.length) {
      res.out.push(L('no hay nada agregado al commit pero hay archivos sin seguimiento presentes (usa "git add" para hacerles seguimiento)'));
      res.explain.push('«Sin seguimiento» significa que git ve el archivo pero no lo ha guardado nunca. Hasta que no hagas git add, no forma parte del repositorio.');
    } else if (!st.conflicts.length) {
      res.out.push(L(headId(s) ? 'nada para hacer commit, el árbol de trabajo está limpio' : 'no hay nada para confirmar (crea/copia archivos y usa "git add" para hacerles seguimiento)'));
      res.explain.push('Árbol limpio: el directorio de trabajo, staging y el último commit son idénticos.');
    }
  };

  GIT.add = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['A', 'all', 'u', 'update', 'p', 'patch', 'n', 'dry-run', 'v', 'verbose', 'f', 'force'], [], 'add');
    if (o.p || o.patch) throw failX('git add -p te deja elegir trozo a trozo qué añadir. En el simulador no hay modo interactivo: añade el archivo entero.', 'error: el modo interactivo (-p) no está disponible en el simulador');
    let specs = [...o._, ...(o.paths || [])];
    if (o.A || o.all) specs = ['.'];
    if (o.u || o.update) {
      if (!specs.length) specs = ['.'];
    }
    if (!specs.length) throw failX('Dile a git qué quieres añadir: un archivo, varios, un patrón como *.txt o «.» para todo.',
      'No se especificó nada, no se agregó nada.', 'ayuda: ¿Tal vez quisiste decir \'git add .\'?');
    const known = (o.u || o.update) ? union(s.index) : union(s.files, s.index);
    const paths = expandPaths(specs, known);
    const added = [], removed = [], resolved = [];
    for (const p of paths) {
      if (p in s.files) {
        const id = blobId(s.files[p]);
        if (s.index[p] !== id || (s.merge && s.merge.conflicts.includes(p))) added.push(p);
        if (!(o.n || o['dry-run'])) s.index[p] = putBlob(s, s.files[p]);
      } else if (p in s.index) {
        removed.push(p);
        if (!(o.n || o['dry-run'])) delete s.index[p];
      }
      if (s.merge && s.merge.conflicts.includes(p) && !(o.n || o['dry-run'])) {
        s.merge.conflicts = s.merge.conflicts.filter(x => x !== p);
        resolved.push(p);
        if (p in s.files && MARKER.test(s.files[p]))
          res.out.push(L(`aviso: ${p} todavía tiene marcadores de conflicto (<<<<<<<, =======, >>>>>>>)`, 'warn'));
      }
    }
    if (o.n || o['dry-run'] || o.v || o.verbose) {
      for (const p of added) res.out.push(L(`add '${p}'`));
      for (const p of removed) res.out.push(L(`remove '${p}'`));
    }
    if (resolved.length) {
      res.explain.push(`Has marcado ${resolved.join(', ')} como resuelto. ${s.merge.conflicts.length ? 'Quedan conflictos por resolver.' : 'No quedan conflictos: termina con git commit.'}`);
    } else if (added.length || removed.length) {
      const what = [...added, ...removed.map(p => p + ' (borrado)')].join(', ');
      res.explain.push(`${what} → staging. Git ha guardado una foto del contenido actual: si vuelves a editar, tendrás que repetir git add para incluir lo nuevo.`);
    } else {
      res.explain.push('No había nada nuevo que añadir: staging ya tenía exactamente ese contenido.');
    }
  };

  GIT.commit = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['a', 'all', 'amend', 'allow-empty', 'no-edit', 'q', 'quiet', 'v'], ['m', 'message'], 'commit');
    if (s.merge && s.merge.conflicts.length) noMergeInProgress(s, 'Hacer un commit');
    let msg = o.m ?? o.message;
    const head = headId(s);
    if (o.amend && !head) throw fail('fatal: No tienes nada que enmendar.');
    if (o.a || o.all) {
      for (const p of Object.keys(s.index)) {
        if (p in s.files) s.index[p] = putBlob(s, s.files[p]);
        else delete s.index[p];
      }
    }
    if (msg === undefined) {
      if (s.merge) msg = s.merge.msg;
      else if (o.amend) msg = s.objects[head].message;
      else throw failX(
        'Un git de verdad abriría un editor (vim, nano...) para que escribas el mensaje. Aquí no hay editor: pásalo con -m.',
        'Falta el mensaje del commit.', 'ayuda: usa git commit -m "describe lo que has cambiado"');
    }
    msg = msg.trim();
    if (!msg) throw fail('Abortando commit debido a que el mensaje está vacío.');
    const parentTree = o.amend ? treeOf(s, s.objects[head].parents[0]) : treeOf(s, head);
    const changes = diffMaps(contents(s, parentTree), contents(s, s.index));
    const sameAsHead = diffMaps(contents(s, treeOf(s, head)), contents(s, s.index)).length === 0;
    if (sameAsHead && !o.amend && !s.merge && !o['allow-empty']) {
      const st = status(s);
      res.out.push(L(branchName(s) ? 'En la rama ' + branchName(s) : 'HEAD desacoplada'));
      if (st.unstaged.length || st.untracked.length) {
        for (const x of st.unstaged) res.out.push(L('\tmodificado:   ' + x.p, 'del'));
        for (const p of st.untracked) res.out.push(L('\t' + p, 'del'));
        res.out.push(L('sin cambios agregados al commit (usa "git add" y/o "git commit -a")'));
        throw failX('Staging está vacío: un commit solo guarda lo que has añadido con git add. Añade primero, o usa git commit -am para incluir los archivos ya seguidos.');
      }
      res.out.push(L(head ? 'nada para hacer commit, el árbol de trabajo está limpio' : 'no hay nada para confirmar'));
      throw failX(head ? 'No hay cambios desde el último commit, así que no hay nada que guardar.' : 'Añade algún archivo con git add antes del primer commit.');
    }
    let parents;
    if (o.amend) parents = s.objects[head].parents;
    else parents = head ? [head] : [];
    if (s.merge && s.merge.kind === 'merge') parents = [...parents, s.merge.theirs];
    const id = makeCommit(s, s.index, parents, msg);
    const kind = o.amend ? 'commit (amend)' : s.merge && s.merge.kind === 'merge' ? 'commit (merge)' : head ? 'commit' : 'commit (initial)';
    moveHead(s, id, `${kind}: ${firstLine(msg)}`);
    const wasMerge = s.merge;
    s.merge = null;
    const where = branchName(s) || 'HEAD desacoplada';
    res.out.push(L(`[${where}${head || o.amend ? '' : ' (commit-raíz)'} ${short(id)}] ${firstLine(msg)}`));
    res.out.push(...statLines(changes));
    res.actions.push({ type: 'select', id });
    if (o.amend) res.explain.push(`--amend no modifica el commit anterior: crea uno nuevo (${short(id)}) que lo sustituye, con otro hash. El viejo, ${short(head)}, queda huérfano (lo verás en git reflog). Por eso no se debe enmendar algo que ya has compartido.`);
    else if (wasMerge) res.explain.push(wasMerge.kind === 'merge'
      ? `Commit de fusión ${short(id)}: tiene dos padres, ${short(parents[0])} y ${short(parents[1])}. Así el historial recuerda que las dos ramas se unieron.`
      : `Revert terminado: ${short(id)} deshace los cambios del commit indicado, sin borrar nada del historial.`);
    else if (!head) res.explain.push(`¡Primer commit! ${short(id)} es la raíz del historial (no tiene padre) y la rama ${where} nace apuntando a él. El hash es una huella del contenido, el autor, la fecha y el mensaje.`);
    else res.explain.push(`Nuevo commit ${short(id)} con padre ${short(head)}. La rama ${where} avanza hasta él; HEAD la sigue.`);
  };

  GIT.log = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['oneline', 'all', 'graph', 'decorate', 'reverse', 'stat', 'p', 'patch', 'first-parent'], ['n', 'max-count', 'author', 'grep'], 'log');
    let max = Infinity;
    if (o.n || o['max-count']) max = +(o.n || o['max-count']);
    const revs = [];
    for (const a of o._) { if (/^-\d+$/.test(a)) max = +a.slice(1); else revs.push(a); }
    let starts;
    if (o.all) {
      starts = [...Object.values(s.refs.heads), ...Object.values(s.refs.tags).map(t => t.target)];
      if (headId(s)) starts.push(headId(s));
    } else if (revs.length) {
      const range = revs.length === 1 && revs[0].includes('..') ? revs[0].split('..') : null;
      if (range) {
        const excl = ancestors(s, resolve(s, range[0] || 'HEAD'));
        const list = [...ancestors(s, resolve(s, range[1] || 'HEAD'))].filter(c => !excl.has(c));
        return printLog(s, list, o, max, res, `Commits que están en ${range[1] || 'HEAD'} pero no en ${range[0] || 'HEAD'}.`);
      }
      starts = revs.map(r => resolve(s, r));
    } else {
      if (!headId(s)) throw failX('La rama aún no tiene commits, así que no hay historial que enseñar.',
        `fatal: tu rama actual '${branchName(s)}' no tiene ningún commit todavía`);
      starts = [headId(s)];
    }
    let list;
    if (o['first-parent']) {
      list = [];
      for (let c = starts[0]; c; c = s.objects[c].parents[0]) list.push(c);
    } else {
      const all = new Set();
      for (const st of starts) for (const c of ancestors(s, st)) all.add(c);
      list = [...all];
    }
    printLog(s, list, o, max, res);
  };

  function printLog(s, list, o, max, res, extra) {
    list.sort((a, b) => s.objects[b].seq - s.objects[a].seq);
    if (o.author) list = list.filter(c => s.objects[c].author.toLowerCase().includes(o.author.toLowerCase()));
    if (o.grep) list = list.filter(c => s.objects[c].message.toLowerCase().includes(o.grep.toLowerCase()));
    list = list.slice(0, max);
    if (o.reverse) list.reverse();
    const ascii = o.graph ? asciiGraph(s, list) : null;
    list.forEach((id, i) => {
      const g = ascii ? [[ascii[i], 'graph']] : [];
      if (o.oneline) {
        res.out.push(P(...g, [short(id), 'hash'], ...decoParts(s, id, 'hash'), [' ' + firstLine(s.objects[id].message), '']));
      } else {
        const hdr = commitHeader(s, id);
        const gap = ascii ? ascii[i].replace('*', '|').replace(/[^|\s]/g, ' ') : '';
        hdr.forEach((l, k) => {
          const pre = ascii ? [[k === 0 ? ascii[i] : gap, 'graph']] : [];
          res.out.push(l.p ? P(...pre, ...l.p) : P(...pre, [l.t, l.c]));
        });
        if (o.stat || o.p || o.patch) {
          const c = s.objects[id];
          const files = diffMaps(contents(s, treeOf(s, c.parents[0])), contents(s, c.tree));
          res.out.push(L(''));
          res.out.push(...(o.p || o.patch ? formatDiff(files) : statLines(files)));
        }
        res.out.push(L(gap));
      }
    });
    res.explain.push(extra || (o.all
      ? 'Con --all ves el historial de todas las ramas, no solo el de la actual. Fíjate en el grafo de la derecha: es lo mismo, dibujado.'
      : 'git log recorre el historial hacia atrás: empieza en HEAD y va saltando de cada commit a su padre. Los commits más nuevos salen arriba.'));
  }

  /** Grafo ASCII sencillo para --graph: una columna por rama viva. */
  function asciiGraph(s, list) {
    const lanes = [];
    return list.map(id => {
      let k = lanes.indexOf(id);
      if (k < 0) { k = lanes.indexOf(null); if (k < 0) { k = lanes.length; lanes.push(null); } }
      const row = lanes.map((x, i) => (i === k ? '*' : x ? '|' : ' '));
      if (!row.length || k >= row.length) row[k] = '*';
      for (let i = 0; i < lanes.length; i++) if (i !== k && lanes[i] === id) lanes[i] = null;
      const ps = s.objects[id].parents;
      lanes[k] = ps[0] || null;
      for (const p of ps.slice(1)) if (!lanes.includes(p)) { const f = lanes.indexOf(null); if (f >= 0) lanes[f] = p; else lanes.push(p); }
      while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop();
      return row.join(' ') + ' ';
    });
  }

  GIT.diff = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['staged', 'cached', 'stat', 'name-only', 'name-status'], [], 'diff');
    const staged = o.staged || o.cached;
    const revs = [], paths = [...(o.paths || [])];
    for (const a of o._) {
      if ((a.includes('..') || tryResolve(s, a)) && !(a in s.files)) revs.push(a);
      else paths.push(a);
    }
    for (const p of paths) if (!(p in s.files) && !(p in s.index) && !p.includes('*') && p !== '.')
      throw fail(`fatal: argumento ambiguo '${p}': revisión desconocida o ruta fuera del árbol de trabajo.`);
    let A, B, what;
    if (revs.length === 1 && revs[0].includes('..')) {
      const [x, y] = revs[0].split(/\.{2,3}/);
      A = contents(s, treeOf(s, resolve(s, x || 'HEAD'))); B = contents(s, treeOf(s, resolve(s, y || 'HEAD')));
      what = `Diferencias entre ${x || 'HEAD'} y ${y || 'HEAD'}: lo que cambia al pasar de uno a otro.`;
    } else if (revs.length >= 2) {
      A = contents(s, treeOf(s, resolve(s, revs[0]))); B = contents(s, treeOf(s, resolve(s, revs[1])));
      what = `Diferencias entre ${revs[0]} y ${revs[1]}. Las líneas con - están en el primero; las de +, en el segundo.`;
    } else if (revs.length === 1) {
      const t = contents(s, treeOf(s, resolve(s, revs[0])));
      A = t; B = staged ? contents(s, s.index) : trackedFiles(s, t);
      what = `Diferencias entre ${revs[0]} y ${staged ? 'staging' : 'tu directorio de trabajo'}.`;
    } else if (staged) {
      A = contents(s, treeOf(s, headId(s))); B = contents(s, s.index);
      what = 'git diff --staged compara staging con el último commit: es exactamente lo que guardará tu próximo commit.';
    } else {
      A = contents(s, s.index); B = trackedFiles(s, A);
      what = 'git diff (sin opciones) compara tu directorio de trabajo con staging: lo que has cambiado y aún no has añadido. Los archivos sin seguimiento no salen.';
    }
    const files = diffMaps(A, B, paths.length ? paths : null);
    if (o['name-only']) files.forEach(f => res.out.push(L(f.path)));
    else if (o['name-status']) files.forEach(f => res.out.push(L(`${f.status}\t${f.path}`)));
    else if (o.stat) res.out.push(...statLines(files));
    else res.out.push(...formatDiff(files));
    if (!files.length) {
      what += staged ? ' Ahora mismo staging no tiene nada nuevo.' : (!revs.length && status(s).staged.length ? ' No sale nada porque tus cambios ya están en staging: prueba git diff --staged.' : ' No hay diferencias.');
    } else {
      what += ' Rojo (-) es lo que se quita; verde (+), lo que se añade. @@ indica en qué líneas está cada trozo.';
    }
    res.explain.push(what);
    res.actions.push({ type: 'diff', files, title: 'git diff' + (args.length ? ' ' + args.join(' ') : '') });
  };
  /** Directorio de trabajo, pero solo con los archivos seguidos (para diff). */
  function trackedFiles(s, ref) {
    const m = {};
    for (const p in s.files) if (p in s.index || p in ref) m[p] = s.files[p];
    return m;
  }

  GIT.show = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['stat', 'name-only', 'oneline'], [], 'show');
    const rev = o._[0] || 'HEAD';
    const colon = rev.indexOf(':');
    if (colon >= 0) {
      const r = rev.slice(0, colon) || 'HEAD', p = rev.slice(colon + 1);
      const t = treeOf(s, resolve(s, r));
      if (!(p in t)) throw fail(`fatal: la ruta '${p}' no existe en '${r}'`);
      for (const l of splitLines(s.objects[t[p]].content)) res.out.push(L(l));
      res.explain.push(`Contenido de ${p} tal y como estaba en ${r}. Git puede enseñarte cualquier archivo en cualquier momento del historial.`);
      return;
    }
    if (!o._[0]) needCommit(s);
    const id = resolve(s, rev);
    const c = s.objects[id];
    if (o.oneline) res.out.push(P([short(id), 'hash'], ...decoParts(s, id, 'hash'), [' ' + firstLine(c.message), '']));
    else res.out.push(...commitHeader(s, id), L(''));
    const files = diffMaps(contents(s, treeOf(s, c.parents[0])), contents(s, c.tree));
    if (o.stat) res.out.push(...statLines(files));
    else if (o['name-only']) files.forEach(f => res.out.push(L(f.path)));
    else res.out.push(...formatDiff(files));
    res.actions.push({ type: 'select', id });
    res.explain.push(c.parents.length > 1
      ? `${short(id)} es un commit de fusión. Los cambios que ves son respecto a su primer padre (${short(c.parents[0])}).`
      : c.parents.length ? `Un commit guarda la foto completa, pero git show te enseña solo lo que cambió respecto a su padre ${short(c.parents[0])}.`
        : `${short(id)} es el primer commit: todo su contenido aparece como añadido.`);
  };

  GIT.restore = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['staged', 'S', 'worktree', 'W'], ['source', 's'], 'restore');
    const specs = [...o._, ...(o.paths || [])];
    if (!specs.length) throw fail('fatal: debes especificar la(s) ruta(s) a restaurar');
    const staged = o.staged || o.S, work = o.worktree || o.W || !staged;
    const src = o.source || o.s;
    const head = headId(s);
    let from;
    if (src) from = treeOf(s, resolve(s, src));
    else if (staged) { needCommit(s); from = treeOf(s, head); }
    else from = s.index;
    const known = union(s.files, s.index, from);
    const paths = expandPaths(specs, known, 'archivo conocido por git');
    const touched = [];
    for (const p of paths) {
      if (staged) {
        const t = src ? from : treeOf(s, head);
        if (p in t) { if (s.index[p] !== t[p]) touched.push(p); s.index[p] = t[p]; }
        else if (p in s.index) { delete s.index[p]; touched.push(p); }
      }
      if (work) {
        const t = staged ? (src ? from : treeOf(s, head)) : from;
        if (p in t) { const c = s.objects[t[p]].content; if (s.files[p] !== c) touched.push(p); s.files[p] = c; }
        else if (!(p in s.index) && !(p in s.files)) throw fail(`error: ruta especificada '${p}' no concordó con ningún archivo conocido por git`);
        else if (src && p in s.files && (p in s.index)) { delete s.files[p]; touched.push(p); }
      }
    }
    if (s.merge) s.merge.conflicts = s.merge.conflicts.filter(p => !paths.includes(p) || !work);
    const list = [...new Set(touched)].join(', ') || 'nada';
    if (staged && !work) res.explain.push(`Has sacado ${list} de staging. Tus cambios siguen intactos en el directorio de trabajo: solo has deshecho el git add.`);
    else if (staged && work) res.explain.push(`${list}: staging y directorio de trabajo vuelven a ser como en el último commit.`);
    else res.explain.push(`${list} vuelve a estar como ${src ? 'en ' + src : 'en staging (o en el último commit si no lo habías añadido)'}. ⚠ Los cambios que tenías sin añadir se han perdido: git nunca los guardó.`);
  };

  GIT.reset = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['soft', 'mixed', 'hard', 'q', 'quiet'], [], 'reset');
    let rev = null;
    const paths = [...(o.paths || [])];
    for (const a of o._) {
      if (!rev && !paths.length && !(a in s.files && !(a in s.refs.heads)) && tryResolve(s, a)) rev = a;
      else paths.push(a);
    }
    if (paths.length) {
      if (o.soft || o.hard) throw fail(`fatal: no se puede hacer un reset ${o.soft ? '--soft' : '--hard'} con rutas.`);
      const t = treeOf(s, rev ? resolve(s, rev) : headId(s));
      const list = expandPaths(paths, union(s.index, t, s.files));
      for (const p of list) { if (p in t) s.index[p] = t[p]; else delete s.index[p]; }
      res.out.push(L('Cambios fuera del área de stage tras el reset:'));
      for (const x of status(s).unstaged) res.out.push(L(`${x.k === 'borrado' ? 'D' : 'M'}\t${x.p}`));
      res.explain.push(`git reset <archivo> saca ${list.join(', ')} de staging (como git restore --staged). El directorio de trabajo no cambia.`);
      return;
    }
    if (!headId(s)) { needCommit(s); }
    const target = resolve(s, rev || 'HEAD');
    const old = headId(s);
    const mode = o.soft ? 'soft' : o.hard ? 'hard' : 'mixed';
    if (mode === 'soft' && s.merge) throw fail('fatal: No se puede hacer un reset --soft en medio de una fusión.');
    moveHead(s, target, `reset: moving to ${rev || 'HEAD'}`);
    if (mode === 'hard') {
      hardReset(s, target);
      res.out.push(L(`HEAD está ahora en ${short(target)} ${firstLine(s.objects[target].message)}`));
    } else if (mode === 'mixed') {
      const t = treeOf(s, target);
      s.index = { ...t };
      s.merge = null;
      const st = status(s);
      if (st.unstaged.length) {
        res.out.push(L('Cambios fuera del área de stage tras el reset:'));
        for (const x of st.unstaged) res.out.push(L(`${x.k === 'borrado' ? 'D' : 'M'}\t${x.p}`));
      }
    }
    res.actions.push({ type: 'select', id: target });
    const lost = old && old !== target && !isAncestor(s, old, target) ? ` El commit ${short(old)} ya no está en ninguna rama, pero no se ha borrado: búscalo con git reflog.` : '';
    const where = branchName(s) ? `la rama ${branchName(s)}` : 'HEAD';
    if (old === target) {
      res.explain.push(mode === 'hard'
        ? '⚠ reset --hard HEAD descarta todos los cambios de staging y del directorio de trabajo en archivos seguidos. Lo no guardado en un commit se pierde.'
        : mode === 'mixed' ? 'git reset (sin commit) vacía staging: lo que habías añadido vuelve a estar solo en el directorio de trabajo.' : 'reset --soft a HEAD no cambia nada.');
    } else if (mode === 'soft') res.explain.push(`--soft: ${where} retrocede a ${short(target)}, pero staging y tus archivos no se tocan. Los cambios de los commits deshechos quedan en staging, listos para otro commit.${lost}`);
    else if (mode === 'mixed') res.explain.push(`--mixed (el modo por defecto): ${where} se mueve a ${short(target)} y staging se iguala a ese commit. Los cambios quedan en tus archivos, sin añadir.${lost}`);
    else res.explain.push(`--hard: ${where}, staging y tus archivos vuelven a ${short(target)}. ⚠ Los cambios sin commit se pierden de verdad.${lost}`);
  };

  GIT.revert = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['no-edit', 'abort', 'continue', 'n', 'no-commit'], ['m'], 'revert');
    if (o.abort) {
      if (!s.merge || s.merge.kind !== 'revert') throw fail('error: no hay ningún revert en curso');
      hardReset(s, headId(s));
      res.explain.push('Revert cancelado: todo vuelve a como estaba antes.');
      return;
    }
    if (o.continue) return GIT.commit(s, [], res);
    if (!o._.length) throw fail('uso: git revert <commit>');
    needCommit(s);
    noMergeInProgress(s, 'Revertir');
    const id = resolve(s, o._[0]);
    const c = s.objects[id];
    if (c.parents.length > 1) throw failX('Revertir un merge exige decir qué padre conservar (-m 1). Es un caso avanzado que el simulador aún no cubre.',
      `error: el commit ${short(id)} es una fusión pero no se dio la opción -m.`);
    const st = status(s);
    if (st.staged.length || st.unstaged.length) throw failX('Guarda o descarta tus cambios antes de revertir.',
      'error: tus cambios locales serían sobrescritos por revert.', 'ayuda: haz commit de tus cambios o guárdalos en un stash para continuar.');
    const head = headId(s);
    const msg = `Revert "${firstLine(c.message)}"\n\nThis reverts commit ${id}.`;
    const m = mergeMaps(contents(s, c.tree), contents(s, treeOf(s, head)), contents(s, treeOf(s, c.parents[0])), 'HEAD', `parent of ${short(id)} (${firstLine(c.message)})`);
    applyMergeResult(s, m);
    if (m.conflicts.length) {
      s.merge = { kind: 'revert', theirs: id, msg, conflicts: m.conflicts };
      for (const p of m.conflicts) res.out.push(L(`CONFLICTO (contenido): Conflicto de fusión en ${p}`, 'del'));
      res.out.push(L(`error: no se pudo revertir ${short(id)}... ${firstLine(c.message)}`, 'err'));
      res.explain.push('El commit que quieres deshacer toca líneas que se han vuelto a cambiar después. Resuelve el conflicto en el editor, haz git add y termina con git commit.');
      return;
    }
    const before = contents(s, treeOf(s, head));
    const nid = makeCommit(s, s.index, [head], msg);
    moveHead(s, nid, `revert: ${firstLine(msg)}`);
    res.out.push(L(`[${branchName(s) || 'HEAD desacoplada'} ${short(nid)}] ${firstLine(msg)}`));
    res.out.push(...statLines(diffMaps(before, contents(s, s.index))));
    res.actions.push({ type: 'select', id: nid });
    res.explain.push(`git revert no borra ${short(id)}: crea un commit nuevo (${short(nid)}) con los cambios contrarios. El historial queda intacto, por eso es la forma segura de deshacer algo que ya compartiste.`);
  };

  function applyMergeResult(s, m) {
    for (const p of union(s.index, m.result)) {
      if (p in m.result) {
        s.files[p] = m.result[p];
        if (!m.conflicts.includes(p)) s.index[p] = putBlob(s, m.result[p]);
      } else if (!m.conflicts.includes(p)) { delete s.files[p]; delete s.index[p]; }
    }
  }

  function prevBranch(s) {
    for (const e of s.reflog) {
      const m = /^checkout: moving from (\S+) to /.exec(e.msg);
      if (m) return m[1];
    }
    return null;
  }

  /** Cambia HEAD a una rama o a un commit (desacoplado). */
  function switchTo(s, res, target, { create, start, detach, how = 'checkout' }) {
    if (s.merge) throw failX('Termina o cancela la fusión antes de cambiar de rama (git merge --abort).',
      'error: necesitas resolver tu índice actual primero', `${s.merge.conflicts.join('\n') || ''}`);
    const from = branchName(s) || short(headId(s) || '');
    if (create) {
      validBranchName(target);
      if (s.refs.heads[target]) throw fail(`fatal: una rama llamada '${target}' ya existe`);
      const sid = start ? resolve(s, start) : headId(s);
      if (!sid) {
        s.HEAD = { type: 'ref', name: target };
        res.out.push(L(`Cambiado a nueva rama '${target}'`));
        res.explain.push(`Aún no hay commits, así que solo cambia el nombre de la rama que nacerá con el primer commit: ${target}.`);
        return;
      }
      const carried = checkoutTree(s, sid);
      s.refs.heads[target] = sid;
      s.HEAD = { type: 'ref', name: target };
      logHead(s, sid, `checkout: moving from ${from} to ${target}`);
      carried.forEach(x => res.out.push(L(`${x.k === 'borrado' ? 'D' : 'M'}\t${x.p}`)));
      res.out.push(L(`Cambiado a nueva rama '${target}'`));
      res.actions.push({ type: 'select', id: sid });
      res.explain.push(`Has creado la rama ${target} apuntando a ${short(sid)} y te has movido a ella. Crear una rama es gratis: solo es una etiqueta nueva. Tus próximos commits la harán avanzar a ella, no a ${from}.`);
      return;
    }
    if (s.refs.heads[target] && !detach) {
      if (branchName(s) === target) { res.out.push(L(`Ya en '${target}'`)); res.explain.push(`Ya estabas en ${target}.`); return; }
      const id = s.refs.heads[target];
      const carried = checkoutTree(s, id);
      s.HEAD = { type: 'ref', name: target };
      logHead(s, id, `checkout: moving from ${from} to ${target}`);
      carried.forEach(x => res.out.push(L(`${x.k === 'borrado' ? 'D' : 'M'}\t${x.p}`)));
      res.out.push(L(`Cambiado a rama '${target}'`));
      res.actions.push({ type: 'select', id });
      res.explain.push(`HEAD ahora apunta a ${target}, y tus archivos se han puesto como en su último commit (${short(id)}).${carried.length ? ' Los cambios sin guardar te han acompañado porque no chocaban con nada.' : ''}`);
      return;
    }
    if (how === 'switch' && !detach) {
      if (tryResolve(s, target)) throw failX(`Para visitar un commit suelto usa git switch --detach ${target} (o git checkout ${target}).`,
        `fatal: se esperaba una rama, se obtuvo commit '${target}'`, `ayuda: Si quieres desacoplar HEAD en el commit, prueba de nuevo con la opción --detach.`);
      throw failX(`No existe la rama ${target}. Para crearla: git switch -c ${target}`, `fatal: referencia inválida: ${target}`);
    }
    const id = resolve(s, target);
    const carried = checkoutTree(s, id);
    s.HEAD = { type: 'detached', id };
    logHead(s, id, `checkout: moving from ${from} to ${target}`);
    carried.forEach(x => res.out.push(L(`${x.k === 'borrado' ? 'D' : 'M'}\t${x.p}`)));
    res.out.push(
      L(`Nota: cambiando a '${target}'.`), L(''),
      L('Te encuentras en estado \'HEAD desacoplada\'. Puedes revisar por aquí, hacer', 'warn'),
      L('cambios experimentales y hacer commits, y puedes descartar cualquier', 'warn'),
      L('commit que hayas hecho en este estado sin impactar a tu rama realizando otro checkout.', 'warn'), L(''),
      L('Si quieres crear una nueva rama para mantener los commits que has creado,', 'dim'),
      L('puedes hacerlo (ahora o después) usando -c con el comando switch. Ejemplo:', 'dim'),
      L('  git switch -c <nombre-de-nueva-rama>', 'dim'), L(''),
      L(`HEAD está ahora en ${short(id)} ${firstLine(s.objects[id].message)}`));
    res.actions.push({ type: 'select', id });
    res.explain.push(`HEAD desacoplada: HEAD apunta directamente al commit ${short(id)}, no a una rama. Es como viajar al pasado para mirar. Si haces commits aquí, ninguna rama los seguirá: crea una con git switch -c si quieres conservarlos.`);
  }

  GIT.checkout = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['f', 'force', 'detach'], ['b', 'B'], 'checkout');
    if (o.b || o.B) {
      if (o.B && s.refs.heads[o.b || o.B]) delete s.refs.heads[o.B];
      return switchTo(s, res, o.b || o.B, { create: true, start: o._[0] });
    }
    // checkout [<rev>] -- <rutas>  /  checkout <rutas>
    const pos = o._;
    let rev = null, paths = [...(o.paths || [])];
    if (o['--']) { rev = pos[0] || null; }
    else if (pos.length === 1 && (s.refs.heads[pos[0]] || tryResolve(s, pos[0]) || pos[0] === '-') && !(pos[0] in s.files)) {
      const t = pos[0] === '-' ? prevBranch(s) : pos[0];
      if (!t) throw fail('error: no hay rama anterior a la que volver');
      return switchTo(s, res, t, { detach: o.detach });
    } else if (pos.length && tryResolve(s, pos[0]) && !(pos[0] in s.files)) { rev = pos[0]; paths.push(...pos.slice(1)); }
    else paths.push(...pos);
    if (!paths.length) {
      if (pos[0]) throw failX(`No hay ninguna rama, commit ni archivo llamado ${pos[0]}. Para crear una rama: git checkout -b ${pos[0]}`,
        `error: ruta especificada '${pos[0]}' no concordó con ningún archivo conocido por git`);
      throw fail('uso: git checkout <rama> | git checkout -- <archivo>');
    }
    const from = rev ? treeOf(s, resolve(s, rev)) : s.index;
    const list = expandPaths(paths, union(from), 'archivo conocido por git');
    for (const p of list) {
      s.files[p] = s.objects[from[p]].content;
      if (rev) s.index[p] = from[p];
    }
    res.out.push(L(`Actualizada${list.length > 1 ? 's' : ''} ${list.length} ruta${list.length > 1 ? 's' : ''} desde ${rev ? short(resolve(s, rev)) : 'el índice'}`));
    res.explain.push(rev
      ? `${list.join(', ')} vuelve a estar como en ${rev}, en staging y en tu directorio. Hoy en día se suele usar git restore --source=${rev} para esto.`
      : `Has descartado los cambios de ${list.join(', ')}. Es lo mismo que git restore, el comando moderno para esto. ⚠ Lo no añadido se pierde.`);
  };

  GIT.switch = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['detach', 'd', 'f', 'force'], ['c', 'C', 'create'], 'switch');
    const c = o.c || o.C || o.create;
    if (c) {
      if (o.C && s.refs.heads[o.C] && branchName(s) !== o.C) delete s.refs.heads[o.C];
      return switchTo(s, res, c, { create: true, start: o._[0], how: 'switch' });
    }
    let t = o._[0];
    if (!t) throw failX('Dile a qué rama quieres ir: git switch <rama>. Para ver las ramas: git branch.', 'fatal: falta el argumento de la rama');
    if (t === '-') { t = prevBranch(s); if (!t) throw fail('fatal: no hay rama anterior a la que volver'); }
    switchTo(s, res, t, { detach: o.detach || o.d, how: 'switch' });
  };

  GIT.branch = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['d', 'D', 'delete', 'm', 'M', 'move', 'v', 'vv', 'a', 'all', 'l', 'list', 'show-current', 'f', 'force', 'merged', 'no-merged'], [], 'branch');
    if (o['show-current']) { if (branchName(s)) res.out.push(L(branchName(s))); return; }
    const pos = o._;
    if (o.d || o.D || o.delete) {
      if (!pos.length) throw fail('fatal: el nombre de la rama es obligatorio');
      for (const b of pos) {
        if (!s.refs.heads[b]) throw fail(`error: rama '${b}' no encontrada`);
        if (branchName(s) === b) throw failX('No puedes borrar la rama en la que estás. Cámbiate a otra primero.', `error: no se puede borrar la rama '${b}' que está en uso`);
        const id = s.refs.heads[b];
        if (!(o.D || o.force || o.f) && headId(s) && !isAncestor(s, id, headId(s)))
          throw failX(`${b} tiene commits que no están en tu rama actual. Si la borras, se quedarían sin rama que los alcance. -D la borra igualmente.`,
            `error: la rama '${b}' no está fusionada por completo.`, `Si estás seguro de querer borrarla, ejecuta 'git branch -D ${b}'.`);
        delete s.refs.heads[b];
        res.out.push(L(`Eliminada la rama ${b} (era ${short(id)}).`));
        res.explain.push(`Solo has borrado la etiqueta ${b}; los commits siguen ahí${isAncestor(s, id, headId(s) || id) ? ' y forman parte de tu rama actual' : ', aunque ahora sin rama (puedes rescatarlos con su hash)'}.`);
      }
      return;
    }
    if (o.m || o.M || o.move) {
      let [a, b] = pos;
      if (!b) { b = a; a = branchName(s); }
      if (!a || !b) throw fail('fatal: el nombre de la rama es obligatorio');
      validBranchName(b);
      const unborn = branchName(s) === a && !s.refs.heads[a];
      if (!s.refs.heads[a] && !unborn) throw fail(`error: rama '${a}' no encontrada`);
      if (s.refs.heads[b] && !o.M) throw fail(`fatal: una rama llamada '${b}' ya existe`);
      if (!unborn) { s.refs.heads[b] = s.refs.heads[a]; delete s.refs.heads[a]; }
      if (branchName(s) === a) s.HEAD.name = b;
      res.explain.push(`La rama ${a} ahora se llama ${b}. Los commits no cambian: solo la etiqueta.`);
      return;
    }
    if (pos.length && !o.merged && !o['no-merged']) {
      const [name, start] = pos;
      validBranchName(name);
      if (s.refs.heads[name] && !(o.f || o.force)) throw fail(`fatal: una rama llamada '${name}' ya existe`);
      const id = start ? resolve(s, start) : headId(s);
      if (!id) throw failX('Una rama tiene que apuntar a un commit, y aún no hay ninguno. Haz tu primer commit.', `fatal: no es un nombre de objeto válido: '${branchName(s)}'.`);
      s.refs.heads[name] = id;
      res.actions.push({ type: 'select', id });
      res.explain.push(`Rama ${name} creada en ${short(id)}. Ojo: sigues en ${branchName(s) || 'HEAD desacoplada'}. Para moverte a ella, git switch ${name} (o créala y cámbiate de una vez con git switch -c).`);
      return;
    }
    const names = Object.keys(s.refs.heads).sort();
    const cur = branchName(s);
    if (s.HEAD.type === 'detached') res.out.push(P(['* ', 'head'], [`(HEAD desacoplada en ${short(s.HEAD.id)})`, 'head']));
    let list = names;
    if (o.merged || o['no-merged']) {
      const h = headId(s);
      list = names.filter(n => isAncestor(s, s.refs.heads[n], h) === !!o.merged);
    }
    for (const n of list) {
      const id = s.refs.heads[n];
      const extra = o.v || o.vv ? [[` ${short(id)} ${firstLine(s.objects[id].message)}`, '']] : [];
      res.out.push(n === cur ? P(['* ', 'head'], [n, 'head'], ...extra) : P(['  ' + n, ''], ...extra));
    }
    if (!names.length && cur) res.explain.push(`Aún no hay ramas: ${cur} nacerá con tu primer commit.`);
    else res.explain.push('El asterisco marca la rama en la que estás (a la que apunta HEAD). Cada rama es solo un puntero a un commit: mira las etiquetas en el grafo.');
  };

  GIT.merge = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['abort', 'continue', 'no-ff', 'ff-only', 'ff', 'no-edit', 'squash'], ['m'], 'merge');
    if (o.abort) {
      if (!s.merge || s.merge.kind !== 'merge') throw fail('fatal: No hay una fusión en progreso (falta MERGE_HEAD).');
      hardReset(s, headId(s));
      res.explain.push('Fusión cancelada: tus archivos y staging vuelven a como estaban antes del git merge.');
      return;
    }
    if (o.continue) {
      if (!s.merge) throw fail('fatal: No hay una fusión en progreso (falta MERGE_HEAD).');
      return GIT.commit(s, [], res);
    }
    if (o.squash) throw fail('error: --squash aún no está disponible en el simulador');
    if (s.merge) noMergeInProgress(s, 'Fusionar');
    const rev = o._[0];
    if (!rev) throw failX('Indica qué rama quieres traer a la actual: git merge <rama>.', 'fatal: No se especificó ningún commit y merge.defaultToUpstream no está configurado.');
    needCommit(s);
    const theirs = resolve(s, rev), ours = headId(s);
    const st = status(s);
    if (st.staged.length || st.unstaged.length) throw failX('Antes de fusionar, deja el árbol limpio: haz commit de tus cambios o guárdalos con git stash.',
      'error: Tus cambios locales serían sobrescritos al fusionar:', ...[...st.staged, ...st.unstaged].map(x => '\t' + x.p),
      'Por favor, confirma tus cambios o guárdalos en un stash antes de fusionar.', 'Abortando');
    const here = branchName(s) || 'HEAD';
    if (isAncestor(s, theirs, ours)) {
      res.out.push(L('Ya está actualizado.'));
      res.explain.push(`Todo lo que hay en ${rev} ya está en ${here}: no hay nada que traer.`);
      return;
    }
    const before = contents(s, treeOf(s, ours));
    if (isAncestor(s, ours, theirs) && !o['no-ff']) {
      checkoutTree(s, theirs);
      moveHead(s, theirs, `merge ${rev}: Fast-forward`);
      res.out.push(L(`Actualizando ${short(ours)}..${short(theirs)}`), L('Fast-forward'));
      res.out.push(...statLines(diffMaps(before, contents(s, s.index))));
      res.actions.push({ type: 'select', id: theirs });
      res.explain.push(`Fast-forward: ${here} no tenía commits propios desde que ${rev} se separó, así que git solo ha adelantado la etiqueta ${here} hasta ${short(theirs)}. No hace falta commit de fusión.`);
      return;
    }
    if (o['ff-only']) throw fail('fatal: No es posible hacer fast-forward, abortando.');
    const base = mergeBase(s, ours, theirs);
    const m = mergeMaps(contents(s, treeOf(s, base)), before, contents(s, treeOf(s, theirs)), 'HEAD', rev);
    const msg = o.m || `Merge ${s.refs.heads[rev] ? 'branch' : 'commit'} '${rev}'${here !== 'main' && here !== 'master' && here !== 'HEAD' ? ' into ' + here : ''}`;
    applyMergeResult(s, m);
    for (const p of m.auto) res.out.push(L(`Auto-fusionando ${p}`));
    if (m.conflicts.length) {
      s.merge = { kind: 'merge', theirs, msg, conflicts: m.conflicts };
      for (const p of m.conflicts) {
        if (!m.auto.includes(p)) res.out.push(L(`Auto-fusionando ${p}`));
        res.out.push(L(`CONFLICTO (contenido): Conflicto de fusión en ${p}`, 'del'));
      }
      res.out.push(L('Fusión automática falló; arregla los conflictos y luego realiza un commit con el resultado.', 'err'));
      res.explain.push(`Conflicto: ${here} y ${rev} cambiaron las mismas líneas de forma distinta desde su ancestro común (${short(base)}), y git no sabe cuál quedarse. Abre el archivo con edit ${m.conflicts[0]}: entre <<<<<<< y ======= está tu versión (HEAD); entre ======= y >>>>>>>, la de ${rev}. Deja el texto como quieras, borra los marcadores, y luego git add + git commit.`);
      return;
    }
    const id = makeCommit(s, s.index, [ours, theirs], msg);
    moveHead(s, id, `merge ${rev}: Merge made by the 'ort' strategy.`);
    res.out.push(L("Merge hecho por la estrategia 'ort'."));
    res.out.push(...statLines(diffMaps(before, contents(s, s.index))));
    res.actions.push({ type: 'select', id });
    res.explain.push(`Fusión de tres bandas: git ha comparado ${here} y ${rev} con su ancestro común (${short(base)}) y ha combinado los cambios de ambos. El resultado es el commit ${short(id)}, con dos padres.`);
  };

  GIT.tag = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['a', 'annotate', 'd', 'delete', 'l', 'list', 'f', 'force', 'n'], ['m', 'message'], 'tag');
    if (o.d || o.delete) {
      for (const t of o._) {
        if (!s.refs.tags[t]) throw fail(`error: tag '${t}' no encontrado.`);
        res.out.push(L(`Eliminado tag '${t}' (era ${short(s.refs.tags[t].target)})`));
        delete s.refs.tags[t];
      }
      return;
    }
    if (!o._.length || o.l || o.list) {
      for (const t of Object.keys(s.refs.tags).sort()) {
        const x = s.refs.tags[t];
        res.out.push(o.n && x.message ? P([t.padEnd(16), 'tag'], [x.message, '']) : L(t, 'tag'));
      }
      res.explain.push('Los tags son nombres fijos para commits importantes, como versiones publicadas.');
      return;
    }
    const [name, rev] = o._;
    validBranchName(name);
    if (s.refs.tags[name] && !(o.f || o.force)) throw fail(`fatal: el tag '${name}' ya existe`);
    if (!rev) needCommit(s);
    const id = resolve(s, rev || 'HEAD');
    const message = o.m || o.message || null;
    if ((o.a || o.annotate) && !message) throw fail('fatal: un tag anotado necesita mensaje: usa -m "mensaje"');
    s.refs.tags[name] = { target: id, message, tagger: s.config['user.name'] };
    res.actions.push({ type: 'select', id });
    res.explain.push(`Tag ${name} → ${short(id)}. A diferencia de una rama, un tag no se mueve cuando haces commits: siempre señalará este commit.${message ? ' Al ser anotado, guarda además un mensaje y quién lo creó.' : ''}`);
  };

  GIT.reflog = (s, args, res) => {
    needRepo(s);
    if (!s.reflog.length) throw fail(`fatal: tu rama actual '${branchName(s)}' no tiene ningún commit todavía`);
    s.reflog.forEach((e, i) => {
      const deco = i === 0 ? decoParts(s, e.id, 'hash') : [];
      res.out.push(P([short(e.id), 'hash'], ...deco, [` HEAD@{${i}}: `, 'dim'], [e.msg, '']));
    });
    res.explain.push('El reflog es el diario de HEAD: cada vez que se mueve, queda apuntado. Es tu red de seguridad: aunque un commit ya no esté en ninguna rama (tras un reset, por ejemplo), aquí ves su hash y lo puedes recuperar con git reset --hard <hash> o git branch rescate <hash>.');
  };

  GIT.blame = (s, args, res) => {
    needRepo(s);
    needCommit(s);
    const f = args.filter(a => !a.startsWith('-'))[0];
    if (!f) throw fail('uso: git blame <archivo>');
    const head = headId(s);
    if (!(f in treeOf(s, head)) && !(f in s.files)) throw fail(`fatal: no existe la ruta ${f} en HEAD`);
    const cur = splitLines(s.files[f] ?? '');
    // owner[i]: commit responsable de la línea i del archivo actual (null = sin commit)
    const owner = new Array(cur.length).fill(null);
    // pos[i]: línea equivalente en el commit que estamos mirando
    let pos = cur.map(() => -1);
    let c = head;
    let text = splitLines(f in treeOf(s, head) ? s.objects[treeOf(s, head)[f]].content : '');
    lineDiff(text, cur).forEach(o => { if (o.t === ' ') pos[o.b] = o.a; });
    while (c && pos.some((p, i) => p >= 0 && !owner[i])) {
      const parent = s.objects[c].parents[0];
      const pt = treeOf(s, parent);
      const ptext = splitLines(f in pt ? s.objects[pt[f]].content : '');
      const map = new Array(text.length).fill(-1);
      lineDiff(ptext, text).forEach(o => { if (o.t === ' ') map[o.b] = o.a; });
      pos = pos.map((p, i) => {
        if (p < 0 || owner[i]) return p;
        if (map[p] < 0 || !parent) { owner[i] = c; return -1; }
        return map[p];
      });
      c = parent; text = ptext;
    }
    cur.forEach((l, i) => {
      const id = owner[i];
      const cm = id && s.objects[id];
      const who = (cm ? cm.author : 'Sin confirmar').slice(0, 12).padEnd(12);
      res.out.push(P([(id ? short(id) : '0000000') + ' ', id ? 'hash' : 'dim'], [`(${who} ${cm ? fmtShortDate(cm.time) : '                '} ${String(i + 1).padStart(3)}) `, 'dim'], [l, '']));
    });
    res.explain.push('git blame («culpar») dice qué commit escribió por última vez cada línea. Ideal para averiguar por qué una línea es como es: luego git show <hash>.');
  };

  GIT.rm = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['cached', 'r', 'f', 'force', 'n', 'q'], [], 'rm');
    const specs = [...o._, ...(o.paths || [])];
    if (!specs.length) throw fail('uso: git rm [--cached] <archivo>...');
    const list = expandPaths(specs, union(s.index));
    for (const p of list) {
      if (!o.cached && !(o.f || o.force) && p in s.files && blobId(s.files[p]) !== s.index[p])
        throw failX('El archivo tiene cambios sin guardar; git se niega a borrarlo para que no los pierdas. Usa -f si de verdad quieres, o --cached para dejarlo en disco.',
          'error: el siguiente archivo tiene modificaciones locales:', '    ' + p, '(usa --cached para conservar el archivo, o -f para forzar su eliminación)');
    }
    for (const p of list) {
      delete s.index[p];
      if (!o.cached) delete s.files[p];
      res.out.push(L(`rm '${p}'`));
    }
    res.explain.push(o.cached
      ? `${list.join(', ')} sale del repositorio en el próximo commit, pero sigue en tu disco como archivo sin seguimiento.`
      : `${list.join(', ')} se borra del disco y el borrado queda en staging, listo para el próximo commit. Seguirá existiendo en los commits anteriores.`);
  };

  GIT.mv = (s, args, res) => {
    needRepo(s);
    const [a, b] = args.filter(x => !x.startsWith('-'));
    if (!a || !b) throw fail('uso: git mv <origen> <destino>');
    if (!(a in s.index)) throw fail(`fatal: no está bajo control de versiones, origen=${a}, destino=${b}`);
    if (!(a in s.files)) throw fail(`fatal: mala fuente, origen=${a}, destino=${b}`);
    validFileName(b);
    if (b in s.files) throw fail(`fatal: destino existe, origen=${a}, destino=${b}`);
    s.files[b] = s.files[a]; delete s.files[a];
    s.index[b] = s.index[a]; delete s.index[a];
    res.explain.push(`Renombrado en disco y en staging. Git no guarda «renombrados»: ve un archivo borrado y otro nuevo con el mismo contenido, y lo deduce.`);
  };

  GIT.clean = (s, args, res) => {
    needRepo(s);
    const o = parseOpts(args, ['n', 'dry-run', 'f', 'force', 'd', 'x', 'q'], [], 'clean');
    const list = status(s).untracked;
    if (!(o.n || o['dry-run'] || o.f || o.force))
      throw failX('Por seguridad, git clean no hace nada sin -f. Prueba antes con -n para ver qué borraría.',
        'fatal: clean.requireForce por defecto en true y ninguno de -i, -n, ni -f entregado; rehusando el clean');
    for (const p of list) {
      if (o.n || o['dry-run']) res.out.push(L(`Será borrado ${p}`));
      else { delete s.files[p]; res.out.push(L(`Borrando ${p}`)); }
    }
    res.explain.push(o.n || o['dry-run'] ? 'Simulacro: no se ha borrado nada.' : '⚠ Los archivos sin seguimiento se han borrado del disco. Como git nunca los guardó, no hay forma de recuperarlos.');
  };

  GIT.stash = (s, args, res) => {
    needRepo(s);
    const sub = ['push', 'save', 'list', 'pop', 'apply', 'drop', 'show', 'clear'].includes(args[0]) ? args[0] : 'push';
    const rest = sub === 'push' && args[0] !== 'push' ? args : args.slice(1);
    const pick = a => {
      const r = a.find(x => !x.startsWith('-'));
      const n = r ? +(/^(?:stash@\{)?(\d+)\}?$/.exec(r) || [])[1] : 0;
      if (Number.isNaN(n) || !s.stash[n]) throw fail(r ? `error: ${r} no es una referencia válida` : 'No se encontraron entradas de stash.');
      return n;
    };
    if (sub === 'list') {
      s.stash.forEach((e, i) => res.out.push(P([`stash@{${i}}`, 'hash'], [`: ${e.msg}`, ''])));
      res.explain.push(s.stash.length ? 'Cada entrada es un cajón con cambios guardados. stash@{0} es el más reciente.' : 'El stash está vacío.');
      return;
    }
    if (sub === 'clear') { s.stash = []; return; }
    if (sub === 'show') {
      const n = pick(rest);
      const e = s.stash[n];
      const files = diffMaps(contents(s, treeOf(s, e.base)), e.files);
      res.out.push(...(rest.includes('-p') ? formatDiff(files) : statLines(files)));
      return;
    }
    if (sub === 'drop') {
      const n = pick(rest);
      res.out.push(L(`Descartado refs/stash@{${n}} (${short(s.stash[n].id)})`));
      s.stash.splice(n, 1);
      res.explain.push('Entrada del stash borrada.');
      return;
    }
    if (sub === 'pop' || sub === 'apply') {
      if (s.merge) noMergeInProgress(s, 'Aplicar un stash');
      const n = pick(rest);
      const e = s.stash[n];
      const base = contents(s, treeOf(s, e.base));
      const changed = union(base, e.files).filter(p => base[p] !== e.files[p]);
      const st = status(s);
      const dirty = new Set([...st.staged, ...st.unstaged].map(x => x.p));
      const clash = changed.filter(p => dirty.has(p));
      if (clash.length) throw failX('El stash toca archivos que tienes modificados. Haz commit o descarta esos cambios antes.',
        'error: Tus cambios locales de los siguientes archivos serían sobrescritos por merge:', ...clash.map(p => '\t' + p), 'Abortando');
      const conflicts = [];
      for (const p of changed) {
        const r = merge3(base[p] ?? null, p in s.files ? s.files[p] : null, e.files[p] ?? null, 'Upstream actualizado', 'Cambios guardados');
        if (r.content == null) { delete s.files[p]; if (p in s.index) delete s.index[p]; }
        else s.files[p] = r.content;
        if (r.conflict) conflicts.push(p);
        if (e.index[p] && !(p in base) && !conflicts.includes(p)) s.index[p] = putBlob(s, s.files[p]);
      }
      for (const p of conflicts) res.out.push(L(`CONFLICTO (contenido): Conflicto de fusión en ${p}`, 'del'));
      GIT.status(s, [], { out: res.out, explain: [], actions: [] });
      if (sub === 'pop' && !conflicts.length) {
        res.out.push(L(`Descartado refs/stash@{${n}} (${short(e.id)})`));
        s.stash.splice(n, 1);
      }
      res.explain.push(conflicts.length
        ? 'Los cambios del stash chocan con otros posteriores. Resuelve los marcadores en el editor. El stash no se ha borrado.'
        : sub === 'pop' ? 'Tus cambios han vuelto al directorio de trabajo y la entrada del stash se ha borrado.' : 'Tus cambios han vuelto, pero la entrada sigue en el stash (apply no la borra; pop sí).');
      return;
    }
    // push
    const o = parseOpts(rest, ['u', 'include-untracked', 'k', 'keep-index', 'q'], ['m', 'message'], 'stash');
    needCommit(s);
    const st = status(s);
    const untracked = o.u || o['include-untracked'];
    if (!st.staged.length && !st.unstaged.length && !(untracked && st.untracked.length))
      throw failX('No hay nada que guardar: tus archivos seguidos están igual que en el último commit.', 'No hay cambios locales para guardar');
    const head = headId(s);
    const files = trackedFiles(s, treeOf(s, head));
    if (untracked) for (const p of st.untracked) files[p] = s.files[p];
    const index = {};
    for (const p in s.index) index[p] = true;
    const label = args[0] === 'save' ? rest.join(' ') : (o.m || o.message);
    const msg = label ? `On ${branchName(s) || '(sin rama)'}: ${label}` : `WIP on ${branchName(s) || '(sin rama)'}: ${short(head)} ${firstLine(s.objects[head].message)}`;
    const id = sha1('stash\n' + msg + JSON.stringify(files) + s.clock++);
    s.stash.unshift({ id, base: head, files, index, msg });
    hardReset(s, head);
    if (untracked) for (const p of st.untracked) delete s.files[p];
    res.out.push(L(`Directorio de trabajo y estado de índice guardados ${msg}`));
    res.explain.push(`Tus cambios están en el cajón (stash@{0}) y el directorio vuelve a estar limpio, como en ${short(head)}. Ya puedes cambiar de rama; recupéralos luego con git stash pop.${!untracked && st.untracked.length ? ' Ojo: los archivos sin seguimiento no se guardan (usa -u para incluirlos).' : ''}`);
  };

  GIT.help = (s, args, res) => {
    const c = args.find(a => !a.startsWith('-'));
    if (c) helpCmd(c, res);
    else helpAll(res);
  };
  GIT.version = (s, args, res) => { res.out.push(L('git version 2.47.0 (Dojo.git)')); };

  /* ══════════════════════ Ejecutor ══════════════════════ */
  function execTokens(s, toks, res) {
    const redirAt = toks.findIndex(t => typeof t === 'object');
    let redir = null;
    if (redirAt >= 0) {
      const file = toks[redirAt + 1];
      if (typeof file !== 'string') throw fail('bash: error sintáctico cerca del elemento inesperado `newline\'');
      redir = { op: toks[redirAt].op, file };
      toks = toks.slice(0, redirAt);
    }
    const [cmd, ...args] = toks;
    if (!cmd) return;
    if (redir && cmd !== 'echo') throw fail('bash: en este dojo la redirección (> y >>) solo funciona con echo');
    if (cmd === 'git') {
      const [sub, ...rest] = args;
      if (!sub || sub === '--help') return helpAll(res);
      if (sub === '--version') return GIT.version(s, rest, res);
      if (rest.includes('-h') || rest.includes('--help')) return helpCmd(sub, res);
      if (GIT[sub]) return GIT[sub](s, rest, res);
      if (DOCS.soon[sub]) throw failX(`${DOCS.soon[sub]} Este comando llegará en la próxima versión de Dojo.git, junto con un remoto simulado.`,
        L(`🚧 git ${sub} todavía no está disponible en el simulador.`, 'warn'));
      const near = closest(sub, GIT_CMDS());
      throw fail(`git: '${sub}' no es un comando de git. Mira 'git help'.`, ...(near ? ['', 'El comando más similar es', '\t' + near] : []));
    }
    if (SHELL[cmd]) return SHELL[cmd](s, args, res, redir);
    if (GIT[cmd] && cmd !== 'help') throw failX(`Los comandos de git empiezan por «git»: prueba git ${toks.join(' ')}`, `bash: ${cmd}: orden no encontrada`);
    throw failX('Escribe help para ver lo que puedes usar.', `bash: ${cmd}: orden no encontrada`);
  }

  /** Ejecuta una línea (admite «&&» y «;»). Modifica el estado y devuelve la salida. */
  function run(s, line) {
    const res = { out: [], explain: [], actions: [], ok: true };
    let toks;
    try { toks = tokenize(line); } catch (e) { res.out.push(...e.lines); res.ok = false; return res; }
    const segs = [[]];
    for (const t of toks) { if (typeof t === 'object' && t.op === '&&') segs.push([]); else segs[segs.length - 1].push(t); }
    for (const seg of segs) {
      try { execTokens(s, seg, res); }
      catch (e) {
        if (!(e instanceof GitError)) throw e;
        res.out.push(...e.lines);
        if (e.explain) res.explain.push(e.explain);
        res.ok = false;
        break;
      }
    }
    return res;
  }

  /** Ejecuta varias líneas (o funciones) de golpe; lanza si alguna falla. Útil para preparar escenarios. */
  function script(s, steps) {
    for (const st of steps) {
      if (typeof st === 'function') { st(s); continue; }
      const r = run(s, st);
      if (!r.ok) throw new Error(`Falló «${st}»: ${r.out.map(l => l.t || (l.p || []).map(x => x[0]).join('')).join(' / ')}`);
    }
    return s;
  }

  /* ══════════════════════ Autocompletado ══════════════════════ */
  function complete(s, line) {
    const toks = line.split(/\s+/);
    const last = toks[toks.length - 1];
    let pool;
    if (toks.length === 1) pool = ['git', ...Object.keys(SHELL)];
    else if (toks[0] === 'git' && toks.length === 2) pool = Object.keys(GIT);
    else if (toks[0] === 'git' && toks[1] === 'stash' && toks.length === 3) pool = ['push', 'list', 'pop', 'apply', 'drop', 'show', 'clear'];
    else {
      const sub = toks[0] === 'git' ? toks[1] : toks[0];
      const refs = [...Object.keys(s.refs.heads), ...Object.keys(s.refs.tags), 'HEAD'];
      const files = union(s.files, s.index);
      pool = ['switch', 'merge', 'branch', 'log', 'rebase', 'tag'].includes(sub) ? [...refs, ...files]
        : ['checkout', 'reset', 'diff', 'show', 'revert'].includes(sub) ? [...refs, ...files] : files;
    }
    const m = [...new Set(pool)].filter(x => x.startsWith(last)).sort();
    return { prefix: line.slice(0, line.length - last.length), matches: m };
  }

  return {
    REPO, sha1, blobId, createState, clone, run, script, status, headId, branchName, resolve, tryResolve,
    treeOf, contents, diffMaps, lineDiff, splitLines, merge3, refsAt, isAncestor, ancestors, mergeBase,
    fmtDate, fmtShortDate, short, firstLine, complete, MARKER,
  };
});
