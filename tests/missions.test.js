/* Cada misión debe poder completarse con su solución, paso a paso, y también por caminos alternativos razonables.
   Ejecuta:  node tests/missions.test.js */
'use strict';
const assert = require('node:assert/strict');
const G = require('../js/git.js');
const M = require('../js/missions.js');
const T = require('../js/texts.js');

const text = r => r.out.map(l => l.t ?? l.p.map(x => x[0]).join('')).join(' / ');
/** Juega una lista de pasos como lo haría la interfaz y devuelve los pasos marcados. */
function play(m, steps, s = m.setup()) {
  let done = M.evaluate(m, s, { lastCmds: [], history: [] }, []);
  const history = [];
  for (const step of steps) {
    if (typeof step === 'function') { step(s); done = M.evaluate(m, s, { lastCmds: ['edit'], history }, done); continue; }
    // Un «!» delante marca un paso que debe fallar (por ejemplo, un push rechazado).
    const expectFail = step.startsWith('!'), cmd = step.replace(/^!/, '');
    const r = G.run(s, cmd);
    assert.equal(r.ok, !expectFail, `«${cmd}» ${expectFail ? 'debía fallar' : 'falló'}: ${text(r)}`);
    history.push(cmd);
    done = M.evaluate(m, s, { lastCmds: M.splitCmds(cmd), history }, done);
  }
  return { s, done };
}

let ok = 0, total = 0;
function t(name, fn) {
  total++;
  try { fn(); ok++; console.log('  ✓', name); } catch (e) { console.log('  ✗', name, '\n    ', e.message); process.exitCode = 1; }
}
const mission = id => M.missions.find(m => m.id === id);
const complete = (id, steps) => {
  const m = mission(id), { done } = play(m, steps);
  assert.equal(done.filter(Boolean).length, m.steps.length, `pasos completados: ${done.map(Boolean)}`);
};

for (const m of M.missions) {
  t(m.title, () => {
    const s = m.setup();
    const done = M.evaluate(m, s, { lastCmds: [], history: [] }, []);
    assert.ok(!done.some(Boolean), 'ningún paso debe estar hecho de entrada');
    complete(m.id, m.solution);
  });
}

/* Caminos alternativos: no hay que hacerlo todo exactamente como dice la guía */
const RESOLVED = T.quijote.replace('lantejas los viernes', 'lentejas los viernes');
t('alternativa · diferencias sin mirar los diffs', () => complete('diferencias', [s => { s.files['quijote.txt'] = RESOLVED; }, 'git add .', 'git commit -m "Lo que sea"']));
t('alternativa · ramas con otro nombre y otro archivo', () => complete('ramas', ['git switch -c segunda-parte', 'echo "Hola" > notas.txt', 'git add .', 'git commit -m "x"', 'git switch main']));
t('alternativa · commit perdido tras equivocarse de hash y repetir el mensaje', () => {
  const m = mission('commit-perdido'), s = m.setup();
  const here = G.short(G.headId(s));
  const lost = G.short(Object.keys(s.objects).find(k => s.objects[k].message === 'Añade las Coplas de Manrique'));
  const { done } = play(m, ['git reflog', '!git reset --hard <' + here + '>', `git reset --hard ${here}`, `git reset --hard ${lost}`, 'git reset --soft HEAD~1', 'git commit -m "Añade las Coplas de Manrique"'], s);
  assert.equal(done.filter(Boolean).length, m.steps.length, `pasos completados: ${done.map(Boolean)}`);
});
t('alternativa · conflicto resuelto en una sola línea', () => complete('conflicto', ['git merge moderniza', s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Resuelto"']));
t('alternativa · cherry-pick con -x (cambia el mensaje)', () => complete('cherry-pick', ['git log --all --oneline', 'git cherry-pick -x borrador~1', 'git log --oneline --all']));
t('alternativa · remoto con otro nombre', () => complete('remoto', ['git remote add github https://git.dojo/estudiante/quijote.git', 'git push -u github main', 'echo "x" >> quijote.txt', 'git commit -am "x"', 'git push', 'git status']));
t('alternativa · equipo con pull --rebase', () => complete('equipo', ['git clone https://git.dojo/equipo/clasicos.git', 'echo "y" >> quijote.txt', 'git commit -am "y"', 'colega', 'git pull --rebase', 'git push']));
t('un paso de «mira» no se salta solo con llegar al estado', () => {
  const m = mission('primer-commit'), { done } = play(m, ['git init']);
  assert.deepEqual(done, [true, false, false, false]);
});

console.log(`\n${ok}/${total} comprobaciones de misiones`);
