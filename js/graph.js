/* Dojo.git — grafo de commits: disposición por carriles (pura) y dibujo en SVG + HTML. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./git.js'));
  else root.GitGraph = factory(root.GitSim);
})(typeof self !== 'undefined' ? self : this, function (G) {
  'use strict';

  const ROW = 36, LANE = 20, PAD = 16;
  const COLORS = ['#7c6fff', '#00e5ff', '#ff6b9d', '#3ddc97', '#febc2e', '#ff8a4c'];

  /** Commits a dibujar: los alcanzables desde ramas, tags y HEAD, más los «huérfanos» que recuerda el reflog. */
  function collect(s) {
    const starts = [...Object.values(s.refs.heads), ...Object.values(s.refs.remotes || {}), ...Object.values(s.refs.tags).map(t => t.target)];
    const h = G.headId(s);
    if (h) starts.push(h);
    if (s.merge && s.objects[s.merge.theirs]) starts.push(s.merge.theirs);
    const live = new Set();
    for (const st of starts) for (const c of G.ancestors(s, st)) live.add(c);
    const ghosts = new Set();
    for (const e of s.reflog) if (e.id && s.objects[e.id] && !live.has(e.id)) for (const c of G.ancestors(s, e.id)) if (!live.has(c)) ghosts.add(c);
    return { ids: [...live, ...ghosts], ghosts };
  }

  function layout(s) {
    const { ids, ghosts } = collect(s);
    ids.sort((a, b) => s.objects[b].seq - s.objects[a].seq);
    const lanes = [];
    const pos = {};
    let width = 0;
    ids.forEach((id, row) => {
      let k = lanes.indexOf(id);
      if (k < 0) { k = lanes.indexOf(null); if (k < 0) { k = lanes.length; lanes.push(null); } }
      for (let i = 0; i < lanes.length; i++) if (i !== k && lanes[i] === id) lanes[i] = null;
      pos[id] = { row, lane: k };
      const ps = s.objects[id].parents;
      lanes[k] = ps[0] || null;
      for (const p of ps.slice(1)) {
        if (lanes.includes(p)) continue;
        const f = lanes.indexOf(null);
        if (f >= 0) lanes[f] = p; else lanes.push(p);
      }
      width = Math.max(width, lanes.length, k + 1);
      while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop();
    });
    const edges = [];
    for (const id of ids) {
      s.objects[id].parents.forEach((p, i) => {
        if (pos[p]) edges.push({ from: id, to: p, first: i === 0, ghost: ghosts.has(id) || ghosts.has(p) });
      });
    }
    return { rows: ids.map(id => ({ id, ...pos[id], ghost: ghosts.has(id) })), pos, edges, width: Math.max(width, 1) };
  }

  const x = lane => PAD + lane * LANE;
  const y = row => ROW / 2 + row * ROW;
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** Dibuja el grafo dentro de `el`. Devuelve la disposición. */
  function render(el, s, { selected, compare, fresh, onPick }) {
    const lay = layout(s);
    if (!lay.rows.length) {
      el.innerHTML = `<div class="graph-empty"><b>○</b>${s.initialized ? 'Aún no hay commits. El primero aparecerá aquí.' : 'Sin repositorio. Escribe <code>git init</code> para empezar.'}</div>`;
      return lay;
    }
    const w = PAD * 2 + (lay.width - 1) * LANE;
    const h = lay.rows.length * ROW;
    const color = lane => COLORS[lane % COLORS.length];
    let paths = '';
    for (const e of lay.edges) {
      const a = lay.pos[e.from], b = lay.pos[e.to];
      const x1 = x(a.lane), y1 = y(a.row), x2 = x(b.lane), y2 = y(b.row);
      let d;
      if (x1 === x2) d = `M${x1},${y1} L${x2},${y2}`;
      else if (e.first) d = `M${x1},${y1} L${x1},${y2 - ROW * 0.75} C${x1},${y2 - ROW * 0.3} ${x2},${y2 - ROW * 0.45} ${x2},${y2}`;
      else d = `M${x1},${y1} C${x1},${y1 + ROW * 0.45} ${x2},${y1 + ROW * 0.3} ${x2},${y1 + ROW * 0.75} L${x2},${y2}`;
      const c = color(e.first ? a.lane : b.lane);
      paths += `<path d="${d}" stroke="${c}" class="edge${e.ghost ? ' ghost' : ''}"/>`;
    }
    const head = G.headId(s);
    let nodes = '';
    for (const r of lay.rows) {
      const c = color(r.lane);
      const cls = ['node', r.ghost && 'ghost', r.id === selected && 'sel', r.id === compare && 'cmp', r.id === fresh && 'fresh'].filter(Boolean).join(' ');
      const merge = s.objects[r.id].parents.length > 1;
      nodes += `<g class="${cls}" data-id="${r.id}">` +
        (r.id === head ? `<circle cx="${x(r.lane)}" cy="${y(r.row)}" r="10.5" class="head-ring" stroke="${c}"/>` : '') +
        `<circle cx="${x(r.lane)}" cy="${y(r.row)}" r="${merge ? 5 : 6.5}" fill="${merge ? 'var(--panel)' : c}" stroke="${c}" stroke-width="${merge ? 3 : 0}"/></g>`;
    }
    let rows = '';
    for (const r of lay.rows) {
      const c = s.objects[r.id];
      const refs = G.refsAt(s, r.id).map(ref => {
        if (ref.kind === 'head' && ref.branch) return `<span class="ref ref-head">HEAD</span><span class="ref ref-branch">${esc(ref.branch)}</span>`;
        return `<span class="ref ref-${ref.kind}"${ref.kind === 'remote' ? ' title="Rama remota: dónde estaba esta rama en el remoto la última vez que hablaste con él"' : ''}>${esc(ref.kind === 'tag' ? '🏷 ' + ref.name.slice(5) : ref.kind === 'remote' ? '☁ ' + ref.name : ref.name)}</span>`;
      }).join('');
      const extra = r.ghost ? '<span class="ref ref-ghost" title="Ninguna rama llega a este commit. Sigue existiendo: búscalo en git reflog.">sin rama</span>' : '';
      const MH = { merge: 'MERGE_HEAD', revert: 'REVERT_HEAD', 'cherry-pick': 'CHERRY_PICK_HEAD', rebase: 'REBASE_HEAD' };
      const theirs = s.merge && s.merge.theirs === r.id ? `<span class="ref ref-merge">${MH[s.merge.kind] || 'MERGE_HEAD'}</span>` : '';
      rows += `<button class="g-row${r.ghost ? ' ghost' : ''}${r.id === selected ? ' sel' : ''}${r.id === compare ? ' cmp' : ''}" data-id="${r.id}" style="top:${r.row * ROW}px;padding-left:${w + 4}px" title="${esc(c.message)}">` +
        `<code class="g-hash">${r.id.slice(0, 7)}</code>${refs}${theirs}${extra}<span class="g-msg">${esc(G.firstLine(c.message))}</span></button>`;
    }
    el.innerHTML = `<div class="graph-canvas" style="height:${h}px"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${paths}${nodes}</svg>${rows}</div>`;
    el.querySelectorAll('.g-row').forEach(b => b.addEventListener('click', ev => onPick(b.dataset.id, ev.shiftKey)));
    return lay;
  }

  return { layout, render, COLORS };
});
