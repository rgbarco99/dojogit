/* Cada ejercicio del examen: no empieza resuelto, su solución lo resuelve y los atajos tramposos no cuentan.
   Ejecuta:  node tests/exam.test.js */
'use strict';
const assert = require('node:assert/strict');
const G = require('../js/git.js');
const E = require('../js/exam.js');

const text = r => r.out.map(l => l.t ?? l.p.map(x => x[0]).join('')).join(' / ');
function play(s, steps) {
  for (const step of steps) {
    if (typeof step === 'function') { step(s); continue; }
    const expectFail = step.startsWith('!'), cmd = step.replace(/^!/, '');
    const r = G.run(s, cmd);
    assert.equal(r.ok, !expectFail, `«${cmd}» ${expectFail ? 'debía fallar' : 'falló'}: ${text(r)}`);
  }
  return s;
}
const ex = id => E.exercises.find(e => e.id === id);

let ok = 0, fails = 0;
function t(name, fn) {
  try { fn(); ok++; console.log('  ✓', name); } catch (e) { fails++; console.log('  ✗', name, '\n    ', e.message); process.exitCode = 1; }
}

assert.equal(E.exercises.length, 20, 'el examen completo tiene 20 ejercicios');
assert.equal(E.pick(10).length, 10, 'el examen corto tiene 10');
assert.deepEqual([...E.exercises.map(e => e.level)], [...E.exercises.map(e => e.level)].sort((a, b) => a - b), 'dificultad creciente');
assert.equal(new Set(E.exercises.map(e => e.id)).size, 20, 'ids únicos');

for (const e of E.exercises) {
  t(`${e.level}★ ${e.title}`, () => {
    const s = e.setup();
    assert.ok(!E.solved(e, s), 'no debe empezar resuelto');
    assert.equal(e.hints.length, 3, 'tres pistas');
    // El estado debe sobrevivir a guardarse en localStorage.
    const s2 = JSON.parse(JSON.stringify(s));
    play(s2, e.solution);
    assert.ok(E.solved(e, s2), 'la solución no lo resuelve: ' + JSON.stringify(E.check(e, s2)));
  });
}

/* Atajos que no deben valer */
const wrong = (id, steps, why) => t(`trampa · ${id}: ${why}`, () => {
  const e = ex(id), s = play(e.setup(), steps);
  assert.ok(!E.solved(e, s), 'no debería contar como resuelto: ' + JSON.stringify(E.check(e, s)));
});
wrong('solo-lo-que-toca', ['git commit -am "Todo"'], 'commit -a se lleva también las Coplas');
wrong('formateador', ['git restore .', 'git clean -f'], 'clean borra prologo.txt');
wrong('integra', ['git branch -D correcciones'], 'borrar sin fusionar');
wrong('urgente', ['git commit -am "Todo junto"'], 'las notas entran en el commit');
wrong('revertir', ['git reset --hard HEAD~3'], 'reset no llega al remoto');
wrong('cereza-remota', ['git fetch', 'git merge origin/experimental'], 'merge trae la rama entera');
wrong('push-rechazado', ['git push --force'], 'forzar machaca a Alex');
wrong('historia-lineal', ['git merge glosario', 'git push'], 'merge crea un commit de fusión');
wrong('rebase-conflicto', ['git switch ortografia', 'git merge main'], 'merge en vez de rebase');
wrong('secreto', ['git rm --cached claves.txt', 'git commit -m "Quita las claves"'], 'quitarlo en un commit nuevo no limpia el historial');
wrong('hotfix', ['git switch -c hotfix v1.0', s => { s.files['quijote.txt'] = s.files['quijote.txt'].replace('lantejas', 'lentejas'); }, 'git commit -am "Corrige"', 'git tag -a v1.0.1 -m "x"'], 'falta llevarlo a main y subirlo');

t('puntuación', () => {
  assert.equal(E.points({ status: 'solved', hints: 0 }), 5);
  assert.equal(E.points({ status: 'solved', hints: 3 }), 2);
  assert.equal(E.points({ status: 'skipped', hints: 1 }), 0);
  const g = E.grade(['a', 'b'], { a: { status: 'solved', hints: 0 }, b: { status: 'solved', hints: 1 } });
  assert.equal(g.total, 9); assert.equal(g.mark, 9);
});

console.log(`\n${ok}/${ok + fails} comprobaciones del examen`);
