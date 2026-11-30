/* Cada misión debe poder completarse con su solución, paso a paso.  Ejecuta:  node tests/missions.test.js */
'use strict';
const assert = require('node:assert/strict');
const G = require('../js/git.js');
const M = require('../js/missions.js');

let ok = 0;
for (const m of M.missions) {
  try {
    const s = m.setup();
    let done = M.evaluate(m, s, { lastCmds: [], history: [] }, []);
    assert.ok(!done[0], 'el primer paso no debe estar hecho de entrada');
    const history = [];
    for (const step of m.solution) {
      if (typeof step === 'function') { step(s); continue; }
      const r = G.run(s, step);
      assert.ok(r.ok, `«${step}» falló: ${r.out.map(l => l.t ?? l.p.map(x => x[0]).join('')).join(' / ')}`);
      history.push(step);
      done = M.evaluate(m, s, { lastCmds: M.splitCmds(step), history }, done);
    }
    assert.equal(done.filter(Boolean).length, m.steps.length, `pasos completados: ${done.map(Boolean)}`);
    ok++;
    console.log('  ✓', m.title);
  } catch (e) {
    console.log('  ✗', m.title, '\n    ', e.message);
    process.exitCode = 1;
  }
}
console.log(`\n${ok}/${M.missions.length} misiones resueltas`);
