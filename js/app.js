/* Dojo.git — interfaz: consola, áreas, grafo, inspector, misiones, editor y certificado. */
(() => {
  'use strict';
  const G = window.GitSim, M = window.GitMissions, X = window.GitExam, T = window.GitTexts, D = window.GitDocs, GR = window.GitGraph;
  const $ = id => document.getElementById(id);
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ══════════════ Persistencia (solo localStorage) ══════════════ */
  const KEY = { mode: 'dojogit-mode', free: 'dojogit-free', prog: 'dojogit-progress', explain: 'dojogit-explain', hist: 'dojogit-history', name: 'dojogit-name', exam: 'dojogit-exam', best: 'dojogit-exam-best' };
  const load = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio o bloqueado */ } };
  const validState = s => !!(s && s.v === 1 && s.objects && s.refs && s.files && G.upgrade(s));

  const freshFree = () => G.createState({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida, 'coplas.txt': T.coplas });
  const newProgress = () => ({ done: [], current: M.missions[0].id, state: null, steps: [], history: [], hint: -1 });

  const MODES = ['missions', 'exam', 'free'];
  let mode = MODES.includes(load(KEY.mode, 'missions')) ? load(KEY.mode, 'missions') : 'missions';
  let free = load(KEY.free, null);
  if (!validState(free)) free = freshFree();
  let prog = load(KEY.prog, null);
  if (!prog || !Array.isArray(prog.done)) prog = newProgress();
  // Examen: null hasta que eliges duración; luego { ids, idx, results, state, hints, t0, phase: run|solved|skipped|done }
  let exam = load(KEY.exam, null);
  if (exam && (!Array.isArray(exam.ids) || (exam.phase !== 'done' && !validState(exam.state)))) exam = null;
  const blank = G.createState({});

  const ui = {
    selected: null, compare: null, view: 'changes', file: null, cmdDiff: null, fresh: null,
    flashes: new Set(), explain: load(KEY.explain, true), history: load(KEY.hist, []), hIdx: -1, draft: '', justDone: new Set(),
  };

  const mission = () => M.missions.find(m => m.id === prog.current) || M.missions[0];
  const S = () => (mode === 'free' ? free : mode === 'exam' ? (exam && exam.phase !== 'done' ? exam.state : blank) : prog.state);
  const explaining = () => ui.explain && mode !== 'exam';
  const exercise = () => (exam ? X.exercises.find(e => e.id === exam.ids[exam.idx]) : null);
  const allDone = () => M.missions.every(m => prog.done.includes(m.id));

  function persist() {
    if (mode === 'free') store(KEY.free, free);
    store(KEY.prog, prog);
    store(KEY.exam, exam);
  }

  function startMission(id) {
    const m = M.missions.find(x => x.id === id) || M.missions[0];
    prog.current = m.id;
    prog.state = m.setup();
    prog.steps = M.evaluate(m, prog.state, { lastCmds: [], history: [] }, []);
    prog.history = [];
    prog.hint = -1;
    Object.assign(ui, { selected: null, compare: null, view: 'changes', file: null, cmdDiff: null, fresh: null });
    persist();
  }
  if (!validState(prog.state)) startMission(prog.current);

  /* ══════════════ Consola ══════════════ */
  const out = $('console-out'), input = $('console-input');

  function promptHTML() {
    const s = S();
    let br = '';
    if (s.initialized) {
      const k = s.merge && s.merge.kind;
      const b = (k === 'rebase' && s.merge.branch) || G.branchName(s) || (G.headId(s) ? G.short(G.headId(s)) + '...' : '');
      const st = !k ? '' : k === 'rebase' ? `|REBASE ${s.merge.step}/${s.merge.total}` : '|' + { merge: 'MERGING', revert: 'REVERTING', 'cherry-pick': 'CHERRY-PICKING' }[k];
      br = ` <span class="p-branch">(${esc(b + st)})</span>`;
    }
    return `<span class="p-user">estudiante@dojo</span>:<span class="p-path">~/dojo</span>${br}$`;
  }
  function printLine(l) {
    const div = document.createElement('div');
    div.className = 'ln' + (l.c ? ' ' + l.c : '');
    if (l.p) for (const [t, c] of l.p) { const sp = document.createElement('span'); if (c) sp.className = c; sp.textContent = t; div.appendChild(sp); }
    else div.textContent = l.t;
    out.appendChild(div);
  }
  const say = (t, c = 'dim') => printLine({ t, c });
  function explain(text) {
    const div = document.createElement('div');
    div.className = 'explain';
    div.textContent = '💡 ' + text;
    out.appendChild(div);
  }
  function echo(cmd) {
    const div = document.createElement('div');
    div.className = 'ln cmd';
    div.innerHTML = promptHTML() + ' ' + esc(cmd);
    out.appendChild(div);
  }
  function welcome() {
    out.innerHTML = '';
    const div = document.createElement('div');
    div.className = 'welcome';
    if (mode === 'free') {
      div.innerHTML = '<b>Modo libre.</b> En la carpeta tienes <b>quijote.txt</b>, <b>vida-es-sueno.txt</b> y <b>coplas.txt</b>, pero aún no hay repositorio: empieza con <b>git init</b>. Escribe <b>help</b> para ver todos los comandos y usa <b>Tab</b> para autocompletar.';
    } else if (mode === 'exam') {
      const e = exercise();
      div.innerHTML = !exam ? '<b>Modo examen.</b> Elige arriba cuántos ejercicios quieres hacer.'
        : exam.phase === 'done' ? '<b>Examen terminado.</b> Tienes el resultado arriba.'
          : `<b>${e.icon} Ejercicio ${exam.idx + 1}: ${esc(e.title)}.</b> Lee la situación y resuélvela como prefieras. Si te atascas, escribe <b>pista</b> (resta un punto).`;
    } else {
      const m = mission();
      div.innerHTML = `<b>${m.icon} Misión ${M.missions.indexOf(m) + 1}: ${esc(m.title)}.</b> Sigue los pasos de arriba. Si te atascas, escribe <b>pista</b>.`;
    }
    out.appendChild(div);
  }
  const scrollEnd = () => { out.scrollTop = out.scrollHeight; };
  const focusInput = () => input.focus({ preventScroll: true });
  function updatePrompt() { $('prompt').innerHTML = promptHTML(); }

  function pushHistory(cmd) {
    if (ui.history[ui.history.length - 1] !== cmd) ui.history.push(cmd);
    if (ui.history.length > 200) ui.history.shift();
    store(KEY.hist, ui.history);
    ui.hIdx = -1;
  }

  function exec(raw) {
    const cmd = raw.trim();
    echo(cmd);
    if (!cmd) return scrollEnd();
    pushHistory(cmd);
    const word = cmd.split(/\s+/)[0];
    if (word === 'history') {
      ui.history.forEach((h, i) => say(String(i + 1).padStart(4) + '  ' + h, ''));
      return scrollEnd();
    }
    if (word === 'pista' || word === 'hint') {
      if (mode === 'missions') showHint();
      else if (mode === 'exam') examHint();
      else say('Las pistas son para las misiones. En el modo libre tienes sugerencias encima de la consola.');
      return scrollEnd();
    }
    const s = S();
    const before = snapshot(s);
    const r = G.run(s, cmd);
    if (r.actions.some(a => a.type === 'clear')) out.innerHTML = '';
    r.out.forEach(printLine);
    if (explaining()) r.explain.forEach(explain);
    ui.cmdDiff = null;
    for (const a of r.actions) {
      if (a.type === 'select') { ui.selected = a.id; ui.compare = null; }
      if (a.type === 'diff' && /\S+\s+\S+\s+\S/.test(cmd.replace(/--(staged|cached)/, ''))) { ui.cmdDiff = { title: a.title, files: a.files }; ui.view = 'changes'; }
    }
    afterChange(before, M.splitCmds(cmd));
    const ed = r.actions.find(a => a.type === 'edit');
    if (ed) openEditor(ed.path);
  }

  /* ══════════════ Cambios de estado ══════════════ */
  function snapshot(s) {
    const sig = new Map();
    const model = areasModel(s);
    for (const area of ['work', 'stage', 'repo']) for (const f of model[area]) sig.set(`${area}:${f.path}`, f.badge + ':' + f.sig);
    return { sig, head: s.initialized ? G.headId(s) : null, commits: new Set(Object.keys(s.objects).filter(k => s.objects[k].type === 'commit')) };
  }

  function afterChange(before, cmds) {
    const s = S();
    const after = snapshot(s);
    ui.flashes = new Set([...after.sig].filter(([k, v]) => before.sig.get(k) !== v).map(([k]) => k));
    ui.fresh = after.head && !before.commits.has(after.head) ? after.head : null;
    if (mode === 'missions') {
      const m = mission();
      prog.history.push(...cmds);
      const prev = prog.steps.slice();
      prog.steps = M.evaluate(m, s, { lastCmds: cmds, history: prog.history }, prog.steps);
      ui.justDone = new Set(prog.steps.map((d, i) => (d && !prev[i] ? i : -1)).filter(i => i >= 0));
      if (ui.justDone.size) prog.hint = -1;
      const complete = prog.steps.filter(Boolean).length === m.steps.length;
      if (complete && !prog.done.includes(m.id)) {
        prog.done.push(m.id);
        toast(allDone() ? '🎓 ¡Todas las misiones completadas! Ya puedes descargar tu certificado.' : '🎉 ¡Misión completada!');
      }
    }
    if (mode === 'exam' && exam && exam.phase === 'run' && X.solved(exercise(), s)) {
      const r = exam.results[exercise().id] = { status: 'solved', hints: exam.hints, ms: Date.now() - exam.t0 };
      exam.phase = 'solved';
      toast(`✅ ¡Resuelto! +${X.points(r)} puntos`);
    }
    persist();
    renderAll();
    scrollEnd();
  }

  /* ══════════════ Áreas ══════════════ */
  function areasModel(s) {
    const work = [], stage = [], repo = [];
    if (!s.initialized) {
      for (const p of Object.keys(s.files).sort()) work.push({ path: p, badge: 'untr', sig: G.blobId(s.files[p]) });
      return { work, stage, repo, st: null };
    }
    const st = G.status(s);
    const conf = new Set(st.conflicts), untr = new Set(st.untracked);
    const unst = new Map(st.unstaged.map(x => [x.p, x.k]));
    const stg = new Map(st.staged.map(x => [x.p, x.k]));
    for (const p of Object.keys(s.files).sort())
      work.push({ path: p, badge: conf.has(p) ? 'conf' : untr.has(p) ? 'untr' : unst.get(p) === 'modificado' ? 'mod' : 'clean', sig: G.blobId(s.files[p]) });
    for (const [p, k] of unst) if (k === 'borrado') work.push({ path: p, badge: 'del', gone: true, sig: '-' });
    for (const p of Object.keys(s.index).sort()) {
      const k = stg.get(p);
      stage.push({ path: p, badge: conf.has(p) ? 'conf' : k === 'nuevo' ? 'new' : k === 'modificado' ? 'mod' : 'clean', sig: s.index[p] });
    }
    for (const [p, k] of stg) if (k === 'borrado') stage.push({ path: p, badge: 'del', gone: true, sig: '-' });
    const tree = G.treeOf(s, G.headId(s));
    for (const p of Object.keys(tree).sort()) repo.push({ path: p, badge: 'clean', sig: tree[p] });
    work.sort((a, b) => a.path.localeCompare(b.path));
    stage.sort((a, b) => a.path.localeCompare(b.path));
    return { work, stage, repo, st };
  }

  const BADGE = { new: ['b-new', 'A', 'nuevo'], mod: ['b-mod', 'M', 'modificado'], del: ['b-del', 'D', 'borrado'], untr: ['b-untr', '??', 'sin seguimiento'], conf: ['b-conf', '!', 'conflicto'] };

  function renderAreas() {
    const s = S();
    const model = areasModel(s);
    const head = s.initialized ? G.headId(s) : null;
    const col = (area, title, sub, items, empty) => `
      <div class="area">
        <div class="area-title">${title} <span class="area-sub">${sub}</span></div>
        ${items.length ? items.map(f => {
          const b = BADGE[f.badge];
          const cls = ['file', f.badge === 'clean' && 'clean', f.gone && 'gone', ui.flashes.has(`${area}:${f.path}`) && 'flash'].filter(Boolean).join(' ');
          return `<button class="${cls}" data-area="${area}" data-path="${esc(f.path)}" title="${esc(f.path)}${b ? ' · ' + b[2] : ''}" ${f.gone ? 'disabled' : ''}><span class="fname">${esc(f.path)}</span>${b ? `<span class="badge ${b[0]}">${b[1]}</span>` : ''}</button>`;
        }).join('') : `<p class="area-empty">${empty}</p>`}
      </div>`;
    $('areas').innerHTML =
      col('work', '📂 Trabajo', 'tus archivos', model.work, 'Carpeta vacía') +
      col('stage', '📋 Staging', 'próximo commit', model.stage, s.initialized ? 'Vacío. Usa <code>git add</code>' : 'Sin repositorio') +
      col('repo', '📦 Repositorio', head ? 'HEAD · ' + G.short(head) : 'último commit', model.repo, s.initialized ? 'Aún no hay commits' : 'Escribe <code>git init</code>');
    $('areas').querySelectorAll('.file:not([disabled])').forEach(b => b.addEventListener('click', () => {
      ui.file = { area: b.dataset.area, path: b.dataset.path };
      ui.view = 'file';
      renderInspector();
    }));
  }

  function renderRemote() {
    const s = S(), el = $('remote');
    const names = s.initialized ? Object.keys(s.remotes) : [];
    el.hidden = !names.length;
    if (!names.length) { el.innerHTML = ''; return; }
    let h = '';
    for (const n of names) {
      const url = s.remotes[n], repo = s.server[url];
      h += `<span class="r-title">☁️ ${esc(n)}</span><span class="r-url" title="${esc(url)}">${esc(url.replace(/^https?:[/][/]/, ''))}</span>`;
      const heads = repo ? Object.keys(repo.heads).sort((a, b) => (b === repo.head) - (a === repo.head) || a.localeCompare(b)) : [];
      if (!heads.length) h += '<span class="rb"><span class="ok">vacío: sube algo con <code>git push</code></span></span>';
      for (const b of heads) {
        const real = repo.heads[b], known = s.refs.remotes[`${n}/${b}`];
        const parts = [];
        if (known !== real) parts.push('<span class="news" title="El remoto tiene commits que tu repositorio aún no ha descargado">🔔 novedades · git fetch</span>');
        const local = Object.keys(s.upstream).find(l => s.upstream[l] === `${n}/${b}` && s.refs.heads[l]);
        if (local && known) {
          const ab = G.aheadBehind(s, s.refs.heads[local], known);
          if (ab.ahead) parts.push(`<span class="up" title="Commits de ${esc(local)} que aún no has subido">↑${ab.ahead}</span>`);
          if (ab.behind) parts.push(`<span class="down" title="Commits de ${esc(n)}/${esc(b)} que aún no has integrado en ${esc(local)}">↓${ab.behind}</span>`);
          if (!ab.ahead && !ab.behind && known === real) parts.push('<span class="ok">al día</span>');
        }
        h += `<span class="rb" title="Rama ${esc(b)} en el servidor"><b>${esc(b)}</b><code>${G.short(real)}</code>${parts.join(' ')}</span>`;
      }
    }
    h += '<button class="chip" id="mate-btn" title="Simula que Alex, de tu equipo, sube un commit al remoto">👥 Push de Alex</button>';
    el.innerHTML = h;
    $('mate-btn').addEventListener('click', () => { exec('colega'); focusInput(); });
  }

  /* ══════════════ Grafo ══════════════ */
  function renderGraph() {
    GR.render($('graph'), S(), {
      selected: ui.selected, compare: ui.compare, fresh: ui.fresh,
      onPick(id, shift) {
        if (shift && ui.selected && ui.selected !== id) ui.compare = id;
        else { ui.selected = id; ui.compare = null; }
        ui.view = 'commit';
        renderGraph();
        renderInspector();
      },
    });
    if (ui.fresh) $('graph').scrollTop = 0;
  }

  /* ══════════════ Diferencias en HTML ══════════════ */
  function highlight(s, other) {
    let p = 0;
    while (p < s.length && p < other.length && s[p] === other[p]) p++;
    let q = 0;
    while (q < s.length - p && q < other.length - p && s[s.length - 1 - q] === other[other.length - 1 - q]) q++;
    const mid = s.length - p - q;
    if (mid <= 0 || mid > s.length * 0.7) return esc(s);
    return esc(s.slice(0, p)) + '<mark>' + esc(s.slice(p, s.length - q)) + '</mark>' + esc(s.slice(s.length - q));
  }
  const row = (cls, a, b, sg, html) => `<div class="dl ${cls}"><span class="n">${a}</span><span class="n">${b}</span><span class="sg">${sg}</span><span class="tx">${html || ' '}</span></div>`;
  function hunksHTML(f) {
    let h = '';
    for (const hk of f.hunks) {
      h += `<div class="dl hk"><span class="tx">@@ -${hk.oldStart},${hk.oldLen} +${hk.newStart},${hk.newLen} @@</span></div>`;
      let a = hk.oldLen ? hk.oldStart : hk.oldStart + 1, b = hk.newLen ? hk.newStart : hk.newStart + 1;
      const L = hk.lines;
      for (let i = 0; i < L.length;) {
        if (L[i].t === '-') {
          let j = i; while (j < L.length && L[j].t === '-') j++;
          let k = j; while (k < L.length && L[k].t === '+') k++;
          const dels = L.slice(i, j), adds = L.slice(j, k), pair = dels.length === adds.length;
          dels.forEach((o, n) => { h += row('del', a++, '', '−', pair ? highlight(o.s, adds[n].s) : esc(o.s)); });
          adds.forEach((o, n) => { h += row('add', '', b++, '+', pair ? highlight(o.s, dels[n].s) : esc(o.s)); });
          i = k;
        } else if (L[i].t === '+') { h += row('add', '', b++, '+', esc(L[i].s)); i++; }
        else { h += row('', a++, b++, '', esc(L[i].s)); i++; }
      }
    }
    return h;
  }
  function diffHTML(files) {
    if (!files.length) return '<p class="insp-empty">Sin diferencias.</p>';
    const tag = { A: ['b-new', 'nuevo'], D: ['b-del', 'borrado'], M: ['b-mod', 'modificado'] };
    return files.map(f => `
      <div class="diff-file">
        <div class="diff-head"><span class="badge ${tag[f.status][0]}">${tag[f.status][1]}</span>${esc(f.path)}
          <span class="stat"><span class="a">+${f.adds}</span> <span class="d">−${f.dels}</span></span></div>
        <div class="diff-body">${hunksHTML(f)}</div>
      </div>`).join('');
  }

  /* ══════════════ Inspector ══════════════ */
  function renderInspector() {
    document.querySelectorAll('#insp-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === ui.view)));
    const s = S(), el = $('inspector');
    if (ui.view === 'changes') el.innerHTML = changesView(s);
    else if (ui.view === 'commit') el.innerHTML = commitView(s);
    else el.innerHTML = fileView(s);
    el.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => { ui.selected = b.dataset.pick; ui.compare = null; renderGraph(); renderInspector(); }));
    el.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openEditor(b.dataset.edit)));
    el.querySelectorAll('[data-close-diff]').forEach(b => b.addEventListener('click', () => { ui.cmdDiff = null; renderInspector(); }));
  }

  function changesView(s) {
    if (!s.initialized) return '<p class="insp-empty">Cuando haya repositorio, aquí verás en directo qué has cambiado en cada área.</p>';
    const st = G.status(s);
    const head = G.contents(s, G.treeOf(s, G.headId(s)));
    const idx = G.contents(s, s.index);
    const work = {};
    for (const p in s.files) if (p in s.index) work[p] = s.files[p];
    let h = '';
    if (ui.cmdDiff) h += `<div class="insp-h">${esc(ui.cmdDiff.title)} <button class="ghost-btn" data-close-diff>✕</button></div>${diffHTML(ui.cmdDiff.files)}`;
    if (s.merge && st.conflicts.length) h += `<p class="insp-tip">⚔️ Conflicto en <b>${st.conflicts.map(esc).join(', ')}</b>. ${st.conflicts.map(p => `<button class="btn btn-ghost" data-edit="${esc(p)}">✎ Editar ${esc(p)}</button>`).join(' ')}</p>`;
    const staged = G.diffMaps(head, idx);
    const unstaged = G.diffMaps(idx, work).filter(f => !st.conflicts.includes(f.path));
    if (staged.length) h += `<div class="insp-h">📋 Preparado para el commit <small>git diff --staged</small></div>${diffHTML(staged)}`;
    if (unstaged.length) h += `<div class="insp-h">📂 Sin añadir <small>git diff</small></div>${diffHTML(unstaged)}`;
    if (st.untracked.length) h += `<div class="insp-h">❔ Sin seguimiento</div><p class="insp-tip">${st.untracked.map(p => `<code>${esc(p)}</code>`).join(' ')} — git aún no los conoce: <code>git add</code> para empezar a seguirlos.</p>`;
    if (!h) h = '<p class="insp-empty">✨ Árbol limpio: tus archivos, staging y el último commit son idénticos.</p>';
    return h;
  }

  function commitView(s) {
    const head = s.initialized ? G.headId(s) : null;
    const id = ui.selected && s.objects[ui.selected] ? ui.selected : head;
    if (!id) return '<p class="insp-empty">Aún no hay commits. Cuando los haya, pulsa uno en el historial para verlo aquí.</p>';
    if (ui.compare && s.objects[ui.compare]) {
      let [a, b] = [id, ui.compare];
      if (s.objects[a].seq > s.objects[b].seq) [a, b] = [b, a];
      const files = G.diffMaps(G.contents(s, s.objects[a].tree), G.contents(s, s.objects[b].tree));
      return `<div class="insp-h">Comparando <small>${G.short(a)} → ${G.short(b)}</small></div>
        <p class="insp-tip">Lo mismo que <code>git diff ${G.short(a)} ${G.short(b)}</code>: qué cambia al pasar del commit más antiguo al más nuevo.</p>${diffHTML(files)}`;
    }
    const c = s.objects[id];
    const refs = G.refsAt(s, id).map(r => r.name).join(', ');
    const files = G.diffMaps(G.contents(s, G.treeOf(s, c.parents[0])), G.contents(s, c.tree));
    const reachable = G.ancestors(s, head).has(id) || Object.values(s.refs.heads).some(h => G.ancestors(s, h).has(id));
    return `
      <div class="commit-card">
        <div class="msg">${esc(c.message)}</div>
        <dl class="kv">
          <dt>commit</dt><dd>${id}</dd>
          ${refs ? `<dt>apuntado por</dt><dd>${esc(refs)}</dd>` : ''}
          <dt>${c.parents.length > 1 ? 'padres' : 'padre'}</dt><dd>${c.parents.length ? c.parents.map(p => `<button data-pick="${p}">${G.short(p)}</button>`).join(' ') : '— (commit raíz)'}</dd>
          <dt>autor</dt><dd>${esc(c.author)} &lt;${esc(c.email)}&gt;</dd>
          <dt>fecha</dt><dd>${G.fmtDate(c.time)}</dd>
          <dt>archivos</dt><dd>${Object.keys(c.tree).map(esc).join(', ') || '—'}</dd>
        </dl>
      </div>
      ${reachable ? '' : '<p class="insp-tip">👻 Ninguna rama llega a este commit. Existe, pero si no lo rescatas (con <code>git branch</code> o <code>git reset</code>) un git real acabaría borrándolo.</p>'}
      <div class="insp-h">${c.parents.length > 1 ? 'Cambios respecto al primer padre' : 'Cambios de este commit'} <small>git show ${G.short(id)}</small></div>
      ${diffHTML(files)}
      <p class="panel-note">Consejo: Mayús+clic en otro commit del historial para compararlos.</p>`;
  }

  function fileView(s) {
    const f = ui.file;
    if (!f) return '<p class="insp-empty">Pulsa un archivo de las tres áreas para ver su contenido.</p>';
    let content = null, label;
    if (f.area === 'work') { content = s.files[f.path]; label = 'Directorio de trabajo'; }
    else if (f.area === 'stage') { content = s.index[f.path] ? s.objects[s.index[f.path]].content : null; label = 'Staging'; }
    else { const t = G.treeOf(s, G.headId(s)); content = t[f.path] ? s.objects[t[f.path]].content : null; label = 'Repositorio (HEAD)'; }
    if (content == null) return `<p class="insp-empty">${esc(f.path)} ya no está en esta área.</p>`;
    const lines = G.splitLines(content);
    const body = lines.map((l, i) => `<div class="dl${G.MARKER.test(l) ? ' conf' : ''}"><span class="n">${i + 1}</span><span class="tx">${esc(l) || ' '}</span></div>`).join('');
    return `<div class="insp-h">${esc(f.path)} <small>${label} · blob ${G.short(G.blobId(content))}</small>
        ${f.area === 'work' ? `<button class="btn btn-ghost" data-edit="${esc(f.path)}">✎ Editar</button>` : ''}</div>
      <div class="diff-file file-view"><div class="diff-body">${body || '<p class="insp-empty">(vacío)</p>'}</div></div>
      ${f.area !== 'work' ? '<p class="panel-note">Esta copia es de solo lectura: git la guarda como un blob identificado por el hash de su contenido.</p>' : ''}`;
  }

  /* ══════════════ Misión ══════════════ */
  function renderMission() {
    const el = $('mission');
    if (mode !== 'missions') { el.innerHTML = ''; return; }
    const m = mission(), idx = M.missions.indexOf(m);
    const done = prog.steps.filter(Boolean).length === m.steps.length;
    const nDone = prog.done.length;
    const now = prog.steps.findIndex(x => !x);
    const dots = M.missions.map((x, i) => `<button class="m-dot${prog.done.includes(x.id) ? ' done' : ''}${x.id === m.id ? ' cur' : ''}" data-mission="${x.id}" title="${i + 1}. ${esc(x.title)}">${prog.done.includes(x.id) && x.id !== m.id ? '✓' : i + 1}</button>`).join('');
    const steps = m.steps.map((st, i) => {
      const cls = prog.steps[i] ? 'ok' + (ui.justDone.has(i) ? ' just' : '') : i === now ? 'now' : 'later';
      return `<li class="${cls}"><span>${st.text}</span></li>`;
    }).join('');
    const hint = prog.hint >= 0 ? `<p class="m-hint">💡 ${esc(m.hints[prog.hint])}</p>` : '';
    const next = M.missions[idx + 1];
    el.innerHTML = `
      <div class="m-track">${dots}<span class="spacer"></span>
        <button class="cert-btn${allDone() ? ' ready' : ''}" id="cert-btn" ${allDone() ? '' : 'disabled'} title="Completa todas las misiones para conseguirlo">🎓 Certificado ${nDone}/${M.missions.length}</button></div>
      <div class="m-title"><span class="m-icon">${m.icon}</span>
        <div><p class="m-kicker">Misión ${idx + 1} de ${M.missions.length} · ${esc(m.concept)}</p><h2>${esc(m.title)}</h2></div></div>
      <details class="m-more" ${prog.steps.some(Boolean) ? '' : 'open'}><summary>La idea</summary>
        <div class="m-intro">${m.intro.map(p => `<p>${p}</p>`).join('')}</div></details>
      <ol class="m-steps">${steps}</ol>
      ${hint}
      ${done ? `<div class="m-done"><h4>🎉 ¡Misión completada!</h4><p>${m.outro}</p>
          <div class="m-actions">${next ? `<button class="btn btn-primary" data-mission="${next.id}">Siguiente: ${esc(next.title)} →</button>`
            : allDone() ? '<button class="btn btn-primary" id="cert-btn-2">🎓 Consigue tu certificado</button>'
              : `<button class="btn btn-primary" data-mission="${(M.missions.find(x => !prog.done.includes(x.id)) || M.missions[0]).id}">Ir a la misión pendiente →</button>`}</div></div>`
        : `<div class="m-actions"><button class="btn btn-ghost" id="hint-btn">💡 Pista</button><button class="btn btn-ghost" id="restart-btn">↺ Reiniciar misión</button></div>`}`;
    el.querySelectorAll('[data-mission]').forEach(b => b.addEventListener('click', () => {
      startMission(b.dataset.mission);
      welcome();
      renderAll();
      focusInput();
    }));
    const hb = $('hint-btn'); if (hb) hb.addEventListener('click', () => { showHint(); focusInput(); });
    const rb = $('restart-btn'); if (rb) rb.addEventListener('click', () => { startMission(m.id); welcome(); renderAll(); focusInput(); });
    [$('cert-btn'), $('cert-btn-2')].forEach(b => b && b.addEventListener('click', openCert));
    const focus = el.querySelector(".m-done") || el.querySelector(".m-steps li.now");
    if (focus && ui.justDone.size && matchMedia("(min-width: 1000px)").matches) focus.scrollIntoView({ block: "nearest", behavior: "smooth" });
    ui.justDone = new Set();
  }

  function showHint() {
    const m = mission();
    prog.hint = (prog.hint + 1) % m.hints.length;
    say('💡 ' + m.hints[prog.hint], 'warn');
    persist();
    renderMission();
    scrollEnd();
  }

  /* ══════════════ Examen ══════════════ */
  const stars = n => `<span class="x-stars" title="Dificultad ${n} de 5">${'★'.repeat(n)}<span class="off">${'★'.repeat(5 - n)}</span></span>`;
  const clock = ms => { const t = Math.round(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const fmtMark = n => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const resetView = () => Object.assign(ui, { selected: null, compare: null, view: 'changes', file: null, cmdDiff: null, fresh: null, flashes: new Set(), examCheck: false });

  function startExam(size) {
    exam = { size, ids: X.pick(size), idx: 0, results: {}, started: Date.now() };
    loadExercise();
  }
  function loadExercise() {
    exam.state = exercise().setup();
    Object.assign(exam, { hints: 0, t0: Date.now(), phase: 'run' });
    resetView();
    persist();
    welcome();
    renderAll();
    focusInput();
  }
  function restartExercise() {
    exam.state = exercise().setup();
    resetView();
    say('# Ejercicio reiniciado: todo vuelve a como estaba al empezar (las pistas ya vistas siguen contando).');
  }
  function examHint() {
    if (!exam || exam.phase !== 'run') return say('Ahora mismo no hay ningún ejercicio en marcha.');
    const e = exercise();
    if (exam.hints >= e.hints.length) say('💡 Ya has visto todas las pistas: ' + e.hints[e.hints.length - 1], 'warn');
    else {
      exam.hints++;
      say(`💡 Pista ${exam.hints} (−1 punto): ${e.hints[exam.hints - 1]}`, 'warn');
    }
    persist();
    renderExam();
    scrollEnd();
  }
  function skipExercise() {
    if (!confirm('¿Saltar este ejercicio? Valdrá 0 puntos y verás una forma de resolverlo.')) return;
    exam.results[exercise().id] = { status: 'skipped', hints: exam.hints, ms: Date.now() - exam.t0 };
    exam.phase = 'skipped';
    persist();
    renderAll();
  }
  function nextExercise() {
    if (exam.idx + 1 < exam.ids.length) { exam.idx++; return loadExercise(); }
    finishExam();
  }
  function finishExam() {
    exam.phase = 'done';
    exam.finished = Date.now();
    delete exam.state;
    const g = X.grade(exam.ids, exam.results), best = load(KEY.best, {});
    if (!best[exam.ids.length] || g.mark > best[exam.ids.length]) { best[exam.ids.length] = g.mark; store(KEY.best, best); }
    resetView();
    persist();
    welcome();
    renderAll();
  }

  function renderExam() {
    const el = $('exam');
    el.hidden = mode !== 'exam';
    if (mode !== 'exam') { el.innerHTML = ''; return; }
    const full = X.exercises.length, short = X.pick(0).length, best = load(KEY.best, {});
    const startBtns = `
      <button class="btn btn-primary" data-start="${short}">Examen corto · ${short} ejercicios</button>
      <button class="btn btn-ghost" data-start="${full}">Examen completo · ${full} ejercicios</button>`;

    if (!exam) {
      el.innerHTML = `
        <div class="m-title"><span class="m-icon">📝</span><div><p class="m-kicker">Pon a prueba lo aprendido</p><h2>Examen</h2></div></div>
        <div class="m-intro">
          <p>Situaciones reales del día a día con git, de menor a mayor dificultad. Cada ejercicio te cuenta el problema y lo que se espera conseguir. <b>Cómo resolverlo es cosa tuya.</b></p>
          <ul class="x-rules">
            <li>Se comprueba el resultado, no los comandos: cualquier camino válido cuenta.</li>
            <li>Cada ejercicio vale ${X.MAX} puntos. Cada pista resta uno; la tercera casi te da la solución.</li>
            <li>Puedes reiniciar un ejercicio sin penalización, o saltarlo (0 puntos).</li>
            <li>No hay explicaciones 💡: solo lo que te diría un git de verdad.</li>
          </ul>
        </div>
        ${best[short] != null || best[full] != null ? `<p class="panel-note">Tu mejor nota: ${[[short, 'corto'], [full, 'completo']].filter(([n]) => best[n] != null).map(([n, l]) => `<b>${fmtMark(best[n])}</b> en el ${l}`).join(' · ')}</p>` : ''}
        <div class="m-actions">${startBtns}</div>`;
    } else if (exam.phase === 'done') {
      const g = X.grade(exam.ids, exam.results);
      const res = exam.ids.map(id => exam.results[id]);
      const solvedN = res.filter(r => r && r.status === 'solved').length, hintsN = res.reduce((n, r) => n + (r ? r.hints : 0), 0);
      const verdict = g.mark >= 9 ? '🏆 Sobresaliente: git no tiene secretos para ti.' : g.mark >= 7 ? '🎉 Notable: te desenvuelves con soltura.'
        : g.mark >= 5 ? '👍 Aprobado. Repasa los ejercicios que se te resistieron.' : '💪 Aún no. Las misiones te ayudarán a coger práctica; luego, vuelve a intentarlo.';
      el.innerHTML = `
        <div class="m-title"><span class="m-icon">🏁</span><div><p class="m-kicker">Examen ${exam.ids.length === full ? 'completo' : 'corto'} terminado</p><h2>Tu resultado</h2></div></div>
        <div class="x-mark"><b>${fmtMark(g.mark)}</b><span>/ 10</span><p>${verdict}</p></div>
        <p class="panel-note">${g.total} de ${g.max} puntos · ${solvedN} de ${exam.ids.length} resueltos · ${hintsN} ${hintsN === 1 ? 'pista' : 'pistas'} · ${clock(exam.finished - exam.started)} en total</p>
        <ol class="x-results">${exam.ids.map((id, i) => {
          const e = X.exercises.find(x => x.id === id), r = exam.results[id];
          const st = !r ? ['pending', 'sin hacer'] : r.status === 'skipped' ? ['skipped', 'saltado'] : ['solved', `${X.points(r)} pts${r.hints ? ` · ${r.hints} ${r.hints === 1 ? 'pista' : 'pistas'}` : ''}`];
          return `<li class="${st[0]}"><span class="x-n">${i + 1}</span><span class="x-t">${e.icon} ${esc(e.title)} ${stars(e.level)}</span><span class="x-s">${st[1]}${r ? ` · ${clock(r.ms)}` : ''}</span></li>`;
        }).join('')}</ol>
        <div class="m-actions">${startBtns}</div>`;
    } else {
      const e = exercise(), s = exam.state, phase = exam.phase;
      const pts = exam.ids.reduce((a, id) => a + X.points(exam.results[id]), 0);
      const dots = exam.ids.map((id, i) => {
        const r = exam.results[id], cls = i === exam.idx ? ' cur' : r ? (r.status === 'solved' ? ' done' : ' skip') : '';
        return `<span class="m-dot x-dot${cls}" title="${i + 1}. ${esc(X.exercises.find(x => x.id === id).title)}">${r && i !== exam.idx ? (r.status === 'solved' ? '✓' : '–') : i + 1}</span>`;
      }).join('');
      const checks = X.check(e, s);
      const goals = checks.map(c => `<li class="${ui.examCheck || phase === 'solved' ? (c.ok ? 'ok' : 'ko') : ''}">${c.text}</li>`).join('');
      const hints = e.hints.slice(0, exam.hints).map((h, i) => `<p class="m-hint">💡 <b>Pista ${i + 1}.</b> ${esc(h)}</p>`).join('');
      const last = exam.idx + 1 >= exam.ids.length;
      const nextBtn = `<button class="btn btn-primary" id="x-next">${last ? 'Ver el resultado 🏁' : 'Siguiente ejercicio →'}</button>`;
      const r = exam.results[e.id];
      el.innerHTML = `
        <div class="m-track">${dots}<span class="spacer"></span><span class="x-score" title="Puntos acumulados">⭐ ${pts} pts</span></div>
        <div class="m-title"><span class="m-icon">${e.icon}</span>
          <div><p class="m-kicker">Ejercicio ${exam.idx + 1} de ${exam.ids.length} · ${stars(e.level)}</p><h2>${esc(e.title)}</h2></div></div>
        <div class="m-intro">${e.story.map(p => `<p>${p}</p>`).join('')}</div>
        <div class="x-goals"><p class="x-goals-h">Lo que se espera${ui.examCheck && phase === 'run' ? ` <small>${checks.filter(c => c.ok).length} de ${checks.length} cumplidos</small>` : ''}</p><ul>${goals}</ul></div>
        ${phase === 'run' ? hints : ''}
        ${phase === 'solved' ? `<div class="m-done"><h4>✅ ¡Resuelto! +${X.points(r)} puntos</h4><p>${e.lesson}</p>${nextBtn}</div>`
          : phase === 'skipped' ? `<div class="m-done x-skipped"><h4>⏭ Saltado</h4><p><b>Una forma de hacerlo:</b> <span class="x-sol">${esc(e.hints[e.hints.length - 1])}</span></p><p>${e.lesson}</p>${nextBtn}</div>`
            : `<div class="m-actions">
                <button class="btn btn-ghost" id="x-hint" ${exam.hints >= e.hints.length ? 'disabled' : ''}>💡 Pista <small>(−1)</small></button>
                <button class="btn btn-ghost" id="x-check" aria-pressed="${!!ui.examCheck}" title="Marca qué criterios cumples ya (no resta puntos)">🔎 Comprobar</button>
                <button class="btn btn-ghost" id="x-skip">⏭ Saltar</button>
                <span class="spacer"></span>
                <button class="btn btn-ghost x-quit" id="x-quit" title="Termina ahora: lo que falte cuenta como 0">Terminar</button>
              </div>`}`;
    }
    el.querySelectorAll('[data-start]').forEach(b => b.addEventListener('click', () => startExam(+b.dataset.start)));
    const on = (id, fn) => { const b = $(id); if (b) b.addEventListener('click', () => { fn(); focusInput(); }); };
    on('x-hint', examHint);
    on('x-check', () => { ui.examCheck = !ui.examCheck; renderExam(); });
    on('x-skip', skipExercise);
    on('x-next', nextExercise);
    on('x-quit', () => { if (confirm('¿Terminar el examen ahora? Los ejercicios que falten valdrán 0 puntos.')) finishExam(); });
    const done = el.querySelector('.m-done');
    if (done && matchMedia('(min-width: 1000px)').matches) done.scrollIntoView({ block: 'nearest' });
  }

  /* ══════════════ Modo libre: sugerencias ══════════════ */
  function suggestions(s) {
    if (!s.initialized) return ['git init', 'ls', 'cat quijote.txt', 'help'];
    const st = G.status(s);
    if (s.merge) {
      const k = s.merge.kind, seq = k === 'rebase' || k === 'cherry-pick';
      return st.conflicts.length ? [`edit ${st.conflicts[0]}`, `git add ${st.conflicts[0]}`, `git ${k} --abort`, 'git status']
        : [seq ? `git ${k} --continue` : 'git commit', 'git status'];
    }
    if (!G.headId(s)) return st.staged.length ? ['git commit -m "Primer commit"', 'git status', 'git diff --staged'] : ['git add .', 'git add quijote.txt', 'git status'];
    const o = [];
    if (st.staged.length) o.push('git diff --staged', 'git commit -m "Describe el cambio"');
    if (st.unstaged.length) o.push('git diff', `git add ${st.unstaged[0].p}`, `git restore ${st.unstaged[0].p}`);
    if (st.untracked.length) o.push(`git add ${st.untracked[0]}`);
    const b = G.branchName(s), up = b && s.upstream[b], t = up && s.refs.remotes[up];
    if (t) {
      const ab = G.aheadBehind(s, G.headId(s), t);
      if (ab.behind) o.push('git pull');
      if (ab.ahead && !ab.behind) o.push('git push');
    }
    if (!o.length) {
      o.push('edit quijote.txt', 'echo "Nueva línea" >> coplas.txt', 'git log --oneline --graph --all');
      o.push(Object.keys(s.refs.heads).length > 1 ? 'git branch -v' : 'git switch -c experimento');
      if (!Object.keys(s.remotes).length) o.push('git remote add origin https://git.dojo/estudiante/dojo.git');
      else if (!up && b) o.push(`git push -u origin ${b}`);
      else o.push('colega', 'git fetch');
      if (s.reflog.length > 1) o.push('git reflog');
    }
    o.push('git status');
    return [...new Set(o)].slice(0, 7);
  }
  function renderFree() {
    $('free-intro').hidden = mode !== 'free';
    if (mode !== 'free') return;
    $('suggest').innerHTML = '<span class="suggest-label">Prueba:</span>' + suggestions(free).map(c => `<button class="chip" data-cmd="${esc(c)}">${esc(c)}</button>`).join('');
    $('suggest').querySelectorAll('.chip').forEach(b => b.addEventListener('click', () => { input.value = b.dataset.cmd; focusInput(); }));
  }

  function renderAll() {
    document.querySelectorAll('.mode-tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
    $('reset-btn').title = mode === 'free' ? 'Borra el repositorio y vuelve a los textos originales' : mode === 'exam' ? 'Vuelve a empezar este ejercicio (no resta puntos)' : 'Vuelve a empezar esta misión';
    $('reset-btn').disabled = mode === 'exam' && !(exam && exam.phase === 'run');
    $('explain-toggle').disabled = mode === 'exam';
    $('explain-toggle').title = mode === 'exam' ? 'En el examen no hay explicaciones: solo los mensajes de git' : 'Explicar qué hace cada comando';
    $('explain-toggle').setAttribute('aria-pressed', String(explaining()));
    renderMission();
    renderExam();
    renderFree();
    renderAreas();
    renderRemote();
    renderGraph();
    renderInspector();
    updatePrompt();
  }

  /* ══════════════ Editor ══════════════ */
  const editor = $('editor');
  let editing = null;
  function openEditor(path) {
    const s = S();
    editing = path;
    $('editor-name').textContent = path + (path in s.files ? '' : ' (nuevo)');
    $('editor-text').value = s.files[path] ?? '';
    $('editor-warn').hidden = !G.MARKER.test(s.files[path] || '');
    editor.showModal();
    const ta = $('editor-text');
    ta.focus();
    const m = /^<{7}/m.exec(ta.value);
    ta.setSelectionRange(m ? m.index : 0, m ? m.index : 0);
  }
  $('editor-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const s = S();
    const before = snapshot(s);
    let text = $('editor-text').value.replace(/\r\n/g, '\n');
    if (text && !text.endsWith('\n')) text += '\n';
    const changed = s.files[editing] !== text;
    s.files[editing] = text;
    editor.close();
    say(`# ${editing} ${changed ? 'guardado' : 'sin cambios'}`);
    if (changed && explaining()) explain(s.initialized
      ? (G.MARKER.test(text) ? `Aún quedan marcadores de conflicto en ${editing}.` : `Has cambiado ${editing} en tu directorio de trabajo. Git lo ve, pero no lo guardará hasta que hagas git add y git commit.`)
      : `Has cambiado ${editing}. Sin repositorio, git no sabe nada de esto.`);
    afterChange(before, ['edit ' + editing]);
    focusInput();
  });
  $('editor-cancel').addEventListener('click', () => { editor.close(); focusInput(); });
  $('editor-text').addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); $('editor-form').requestSubmit(); }
    if (ev.key === 'Tab') { ev.preventDefault(); document.execCommand('insertText', false, '    '); }
  });
  editor.addEventListener('close', () => focusInput());

  /* ══════════════ Chuleta ══════════════ */
  function renderCheat() {
    $('cheat-body').innerHTML = D.groups.map(g => `
      <div class="cheat-group"><h4>${esc(g.name)}</h4>
        ${g.cmds.map(c => `<div class="cheat-item"><b>git ${c}</b><p>${esc(D.git[c].what)}</p>
          ${D.git[c].usage.map(u => `<code data-cmd="${esc(u.split(/\s{2,}|\s\(/)[0])}">${esc(u)}</code>`).join('')}</div>`).join('')}
      </div>`).join('') + `
      <div class="cheat-group"><h4>Consola</h4>${Object.entries(D.shell).map(([c, d]) => `<div class="cheat-item"><b>${c}</b><p>${esc(d)}</p></div>`).join('')}
        <div class="cheat-item"><b>Atajos</b><p>↑/↓ historial · Tab autocompleta · Ctrl+L limpia · encadena con &&</p></div></div>`;
    $('cheat-body').querySelectorAll('code[data-cmd]').forEach(c => c.addEventListener('click', () => {
      input.value = c.dataset.cmd.replace(/<[^>]+>/g, '').trim() + (/<[^>]+>/.test(c.dataset.cmd) ? ' ' : '');
      $('cheat').close();
      focusInput();
    }));
  }
  $('cheat-open').addEventListener('click', () => { renderCheat(); $('cheat').showModal(); });
  $('cheat-close').addEventListener('click', () => $('cheat').close());

  /* ══════════════ Certificado ══════════════ */
  const certDate = () => { const d = load('dojogit-cert-date', null); if (d) return d; const n = new Date().toISOString().slice(0, 10); store('dojogit-cert-date', n); return n; };
  function openCert() {
    if (!allDone()) return toast('Completa todas las misiones para desbloquearlo');
    $('cert-name').value = load(KEY.name, '');
    $('cert').showModal();
    drawCert();
    $('cert-name').focus();
  }
  function roundRect(x, X, Y, W, H, r) {
    x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r);
    x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath();
  }
  async function drawCert() {
    const name = $('cert-name').value.trim();
    $('cert-download').disabled = !name;
    const c = $('cert-canvas'), x = c.getContext('2d'), W = c.width, H = c.height;
    try { await Promise.all(['700 100px "Space Grotesk"', '600 30px "JetBrains Mono"', '400 30px Inter'].map(f => document.fonts.load(f))); } catch { /* fuentes del sistema */ }
    x.clearRect(0, 0, W, H);
    x.fillStyle = '#0a0a13'; x.fillRect(0, 0, W, H);
    const glow = (cx, cy, r, col) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); };
    glow(W * 0.85, 0, 900, 'rgba(124,111,255,0.32)');
    glow(0, H, 800, 'rgba(0,229,255,0.14)');
    const grad = x.createLinearGradient(0, 0, W, H); grad.addColorStop(0, '#7c6fff'); grad.addColorStop(1, '#00e5ff');
    x.lineWidth = 5; x.strokeStyle = grad; roundRect(x, 40, 40, W - 80, H - 80, 36); x.stroke();
    x.lineWidth = 1.5; x.strokeStyle = 'rgba(255,255,255,0.1)'; roundRect(x, 62, 62, W - 124, H - 124, 26); x.stroke();

    // Grafo de las misiones a la izquierda: una rama principal y una que se separa y vuelve.
    const gx = 170, top = 190, step = (H - 380) / (M.missions.length - 1);
    const cols = GR.COLORS;
    x.lineWidth = 5; x.strokeStyle = cols[0];
    x.beginPath(); x.moveTo(gx, top); x.lineTo(gx, top + step * (M.missions.length - 1)); x.stroke();
    x.strokeStyle = cols[2];
    x.beginPath(); x.moveTo(gx, top + step * 2); x.bezierCurveTo(gx, top + step * 2.6, gx + 60, top + step * 2.4, gx + 60, top + step * 3);
    x.lineTo(gx + 60, top + step * 4); x.bezierCurveTo(gx + 60, top + step * 4.6, gx, top + step * 4.4, gx, top + step * 5); x.stroke();
    M.missions.forEach((m, i) => {
      const cy = top + step * i, cx = i === 3 ? gx + 60 : gx;
      x.fillStyle = '#0a0a13'; x.beginPath(); x.arc(cx, cy, 24, 0, Math.PI * 2); x.fill();
      x.lineWidth = 4; x.strokeStyle = i === 3 ? cols[2] : cols[i % 2 ? 1 : 0]; x.stroke();
      x.font = '24px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#fff'; x.fillText(m.icon, cx, cy + 1);
    });

    const cx = W / 2 + 90;
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = '#9090b0'; x.font = '600 24px "JetBrains Mono", monospace';
    if ('letterSpacing' in x) x.letterSpacing = '8px';
    x.fillText('CERTIFICADO DE FINALIZACIÓN', cx, 200);
    if ('letterSpacing' in x) x.letterSpacing = '0px';
    x.font = '700 120px "Space Grotesk", sans-serif';
    const tw = x.measureText('Dojo.git').width;
    const tg = x.createLinearGradient(cx - tw / 2, 0, cx + tw / 2, 0); tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.45, '#c9c3ff'); tg.addColorStop(1, '#00e5ff');
    x.fillStyle = tg; x.fillText('Dojo.git', cx, 330);
    x.fillStyle = '#9090b0'; x.font = '400 32px Inter, sans-serif'; x.fillText('Se certifica que', cx, 430);
    let size = 88;
    x.font = `700 ${size}px "Space Grotesk", sans-serif`;
    while (x.measureText(name || 'Tu nombre').width > 1050 && size > 40) { size -= 4; x.font = `700 ${size}px "Space Grotesk", sans-serif`; }
    x.fillStyle = name ? '#ffffff' : 'rgba(255,255,255,0.25)'; x.fillText(name || 'Tu nombre', cx, 540);
    x.fillStyle = grad; x.fillRect(cx - 300, 575, 600, 4);
    x.fillStyle = '#d6d6ea'; x.font = '400 30px Inter, sans-serif';
    [`ha completado las ${M.missions.length} misiones de Dojo.git y sabe hacer commits, leer`, 'diferencias, deshacer cambios, trabajar con ramas, fusionarlas, resolver',
      'conflictos, rescatar commits con el reflog, reescribir la historia con', 'rebase y cherry-pick y colaborar con su equipo a través de un remoto.']
      .forEach((l, i) => x.fillText(l, cx, 650 + i * 44));

    const date = certDate();
    const code = G.sha1(`${name}|${date}|${M.missions.map(m => m.id).join(',')}`);
    const nice = new Date(date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    x.textAlign = 'left';
    x.fillStyle = '#5a5a7a'; x.font = '600 20px "JetBrains Mono", monospace'; x.fillText('FECHA', 330, 900);
    x.fillStyle = '#f2f2f8'; x.font = '500 30px Inter, sans-serif'; x.fillText(nice, 330, 942);
    x.textAlign = 'right';
    x.fillStyle = '#5a5a7a'; x.font = '600 20px "JetBrains Mono", monospace'; x.fillText('CÓDIGO', W - 150, 900);
    x.fillStyle = '#febc2e'; x.font = '600 30px "JetBrains Mono", monospace'; x.fillText('commit ' + code.slice(0, 10), W - 150, 942);
    x.textAlign = 'center';
    x.fillStyle = 'rgba(124,111,255,0.18)'; x.beginPath(); x.arc(cx, 920, 62, 0, Math.PI * 2); x.fill();
    x.lineWidth = 3; x.strokeStyle = grad; x.stroke();
    x.fillStyle = '#fff'; x.font = '60px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; x.textBaseline = 'middle'; x.fillText('🥋', cx, 924);
  }
  $('cert-name').addEventListener('input', () => { store(KEY.name, $('cert-name').value.trim()); drawCert(); });
  $('cert-close').addEventListener('click', () => $('cert').close());
  $('cert-download').addEventListener('click', () => {
    $('cert-canvas').toBlob(b => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = 'certificado-dojo-git.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });

  /* ══════════════ Entrada de la consola ══════════════ */
  $('console-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const v = input.value;
    input.value = '';
    exec(v);
  });
  input.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      if (!ui.history.length) return;
      ev.preventDefault();
      if (ui.hIdx === -1) { if (ev.key === 'ArrowDown') return; ui.draft = input.value; ui.hIdx = ui.history.length; }
      ui.hIdx += ev.key === 'ArrowUp' ? -1 : 1;
      if (ui.hIdx < 0) ui.hIdx = 0;
      if (ui.hIdx >= ui.history.length) { ui.hIdx = -1; input.value = ui.draft; return; }
      input.value = ui.history[ui.hIdx];
      requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
    } else if (ev.key === 'Tab') {
      ev.preventDefault();
      const { prefix, matches } = G.complete(S(), input.value);
      if (matches.length === 1) input.value = prefix + matches[0] + ' ';
      else if (matches.length > 1) {
        let common = matches[0];
        for (const m of matches) while (!m.startsWith(common)) common = common.slice(0, -1);
        const last = input.value.slice(prefix.length);
        if (common.length > last.length) input.value = prefix + common;
        else { echo(input.value); say(matches.join('   '), 'comp'); scrollEnd(); }
      }
    } else if (ev.key === 'l' && ev.ctrlKey) {
      ev.preventDefault();
      out.innerHTML = '';
    } else if (ev.key === 'c' && ev.ctrlKey && input.selectionStart === input.selectionEnd) {
      ev.preventDefault();
      echo(input.value + '^C');
      input.value = '';
      scrollEnd();
    }
  });
  out.addEventListener('mouseup', () => { if (!String(window.getSelection())) focusInput(); });

  // Pulsar un comando de la guía lo copia en la consola (sin ejecutarlo: escribir es parte de aprender).
  document.querySelector('.guide').addEventListener('click', ev => {
    const c = ev.target.closest('code');
    if (!c) return;
    const text = c.textContent.trim();
    if (!/^(git|edit|echo|ls|cat|touch|rm|mv|nano|vim|colega)\b/.test(text)) return;
    const hole = text.indexOf('<');
    input.value = hole >= 0 ? text.slice(0, hole) : text;
    focusInput();
    input.setSelectionRange(input.value.length, input.value.length);
  });

  /* ══════════════ Barra superior ══════════════ */
  document.querySelectorAll('.mode-tab').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.mode === mode) return;
    mode = b.dataset.mode;
    store(KEY.mode, mode);
    Object.assign(ui, { selected: null, compare: null, view: 'changes', file: null, cmdDiff: null, fresh: null, flashes: new Set() });
    welcome();
    renderAll();
    focusInput();
  }));
  document.querySelectorAll('#insp-tabs button').forEach(b => b.addEventListener('click', () => { ui.view = b.dataset.view; renderInspector(); }));
  $('reset-btn').addEventListener('click', () => {
    if (mode === 'free') {
      if (!confirm('¿Borrar el repositorio y volver a los textos originales?')) return;
      free = freshFree();
      Object.assign(ui, { selected: null, compare: null, file: null, cmdDiff: null, fresh: null, flashes: new Set() });
    } else if (mode === 'exam') {
      if (!exam || exam.phase !== 'run') return;
      restartExercise();
    } else startMission(prog.current);
    persist();
    welcome();
    renderAll();
    focusInput();
  });
  function setExplain(on) {
    ui.explain = on;
    store(KEY.explain, on);
    $('explain-toggle').setAttribute('aria-pressed', String(on));
  }
  $('explain-toggle').addEventListener('click', () => { setExplain(!ui.explain); toast(ui.explain ? '💡 Explicaciones activadas' : 'Explicaciones desactivadas'); });
  $('theme-toggle').addEventListener('click', () => {
    const t = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('portfolio-theme', t); } catch { /* nada */ }
  });

  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  /* ══════════════ Arranque ══════════════ */
  setExplain(ui.explain);
  welcome();
  renderAll();
  focusInput();
})();
