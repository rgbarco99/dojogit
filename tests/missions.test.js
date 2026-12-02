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
      // Un «!» delante marca un paso que debe fallar (por ejemplo, un push rechazado).
      const expectFail = step.startsWith('!'), cmd = step.replace(/^!/, '');
      const r = G.run(s, cmd);
      assert.equal(r.ok, !expectFail, `«${cmd}» ${expectFail ? 'debía fallar' : 'falló'}: ${r.out.map(l => l.t ?? l.p.map(x => x[0]).join('')).join(' / ')}`);
      history.push(cmd);
      done = M.evaluate(m, s, { lastCmds: M.splitCmds(cmd), history }, done);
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
