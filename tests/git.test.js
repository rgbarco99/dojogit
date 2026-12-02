/* Pruebas del motor de git.  Ejecuta:  node tests/git.test.js */
'use strict';
const assert = require('node:assert/strict');
const G = require('../js/git.js');
const T = require('../js/texts.js');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const text = r => r.out.map(l => l.t ?? l.p.map(x => x[0]).join('')).join('\n');
const fresh = () => G.createState({ 'quijote.txt': T.quijote, 'vida.txt': T.vida });
const repo = () => G.script(fresh(), ['git init', 'git add .', 'git commit -m "Inicio"']);
const sh = (s, line) => { const r = G.run(s, line); return Object.assign(r, { text: text(r) }); };

test('SHA-1: vector de referencia', () => {
  assert.equal(G.sha1('abc'), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal(G.sha1(''), 'da39a3ee5e6b4b0d3255bfef95601890afd80709');
});

test('El hash de un blob coincide con git hash-object', () => {
  assert.equal(G.blobId('hello\n'), 'ce013625030ba8dba906f756967f9e9ca394464a');
  assert.equal(G.blobId(''), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
});

test('Sin repositorio, git avisa', () => {
  const r = sh(fresh(), 'git status');
  assert.equal(r.ok, false);
  assert.match(r.text, /no es un repositorio git/);
});

test('init → add → commit', () => {
  const s = fresh();
  sh(s, 'git init');
  assert.match(sh(s, 'git status').text, /Archivos sin seguimiento/);
  sh(s, 'git add quijote.txt');
  assert.deepEqual(G.status(s).staged, [{ p: 'quijote.txt', k: 'nuevo' }]);
  const r = sh(s, 'git commit -m "Primer capítulo"');
  assert.ok(r.ok, r.text);
  assert.match(r.text, /\[main \(commit-raíz\) [0-9a-f]{7}\] Primer capítulo/);
  assert.deepEqual(G.status(s).untracked, ['vida.txt']);
  assert.equal(s.reflog.length, 1);
});

test('commit sin cambios o sin mensaje falla', () => {
  const s = repo();
  assert.equal(sh(s, 'git commit -m "nada"').ok, false);
  s.files['quijote.txt'] += 'Línea nueva\n';
  assert.match(sh(s, 'git commit').text, /Falta el mensaje/);
  const r = sh(s, 'git commit -am "con -a"');
  assert.ok(r.ok, r.text);
  assert.match(r.text, /1 archivo cambiado, 1 inserción\(\+\)/);
});

test('diff, diff --staged y diff entre commits', () => {
  const s = repo();
  s.files['quijote.txt'] = s.files['quijote.txt'].replace('lantejas', 'lentejas');
  let r = sh(s, 'git diff');
  assert.match(r.text, /^-lantejas los viernes,$/m);
  assert.match(r.text, /^\+lentejas los viernes,$/m);
  assert.match(r.text, /^@@ -4,7 \+4,7 @@$/m);
  assert.equal(sh(s, 'git diff --staged').text, '');
  sh(s, 'git add quijote.txt');
  assert.equal(sh(s, 'git diff').text, '');
  assert.match(sh(s, 'git diff --cached').text, /\+lentejas/);
  sh(s, 'git commit -m "Ortografía"');
  assert.match(sh(s, 'git diff HEAD~1 HEAD').text, /\+lentejas/);
  assert.match(sh(s, 'git diff HEAD~1..HEAD -- quijote.txt').text, /\+lentejas/);
});

test('Revisiones: HEAD~n, ^, hash corto, tags y HEAD@{n}', () => {
  const s = repo();
  const first = G.headId(s);
  sh(s, 'echo "uno" >> vida.txt && git commit -am "Dos"');
  sh(s, 'echo "dos" >> vida.txt && git commit -am "Tres"');
  assert.equal(G.resolve(s, 'HEAD~2'), first);
  assert.equal(G.resolve(s, 'HEAD^^'), first);
  assert.equal(G.resolve(s, first.slice(0, 5)), first);
  sh(s, 'git tag v1 HEAD~2');
  assert.equal(G.resolve(s, 'v1'), first);
  assert.equal(G.resolve(s, 'HEAD@{2}'), first);
  assert.equal(sh(s, 'git show HEAD~9').ok, false);
});

test('restore y restore --staged', () => {
  const s = repo();
  const orig = s.files['quijote.txt'];
  s.files['quijote.txt'] = 'roto\n';
  s.files['borrador.txt'] = 'x\n';
  sh(s, 'git add borrador.txt');
  sh(s, 'git restore --staged borrador.txt');
  assert.ok(!('borrador.txt' in s.index));
  assert.ok('borrador.txt' in s.files);
  sh(s, 'git restore quijote.txt');
  assert.equal(s.files['quijote.txt'], orig);
});

test('reset --soft, --mixed y --hard', () => {
  const s = repo();
  const base = G.headId(s);
  sh(s, 'echo "a" >> vida.txt && git commit -am "A"');
  sh(s, 'git reset --soft HEAD~1');
  assert.equal(G.headId(s), base);
  assert.equal(G.status(s).staged.length, 1);
  sh(s, 'git commit -m "A otra vez" && git reset HEAD~1');
  assert.equal(G.status(s).staged.length, 0);
  assert.equal(G.status(s).unstaged.length, 1);
  sh(s, 'git commit -am "A de nuevo"');
  const lost = G.headId(s);
  const r = sh(s, 'git reset --hard HEAD~1');
  assert.match(r.text, /HEAD está ahora en/);
  assert.equal(G.status(s).unstaged.length, 0);
  assert.match(sh(s, 'git reflog').text, new RegExp(lost.slice(0, 7)));
  sh(s, `git reset --hard ${lost.slice(0, 7)}`);
  assert.equal(G.headId(s), lost);
});

test('Ramas: crear, cambiar, borrar', () => {
  const s = repo();
  sh(s, 'git switch -c capitulo-2');
  assert.equal(G.branchName(s), 'capitulo-2');
  sh(s, 'echo "Capítulo II" > cap2.txt && git add cap2.txt && git commit -m "Cap 2"');
  sh(s, 'git switch main');
  assert.ok(!('cap2.txt' in s.files), 'el archivo desaparece al volver a main');
  assert.match(sh(s, 'git branch -d capitulo-2').text, /no está fusionada/);
  sh(s, 'git switch -');
  assert.equal(G.branchName(s), 'capitulo-2');
  assert.ok('cap2.txt' in s.files);
  assert.equal(sh(s, 'git branch -d capitulo-2').ok, false, 'no se borra la rama actual');
});

test('Cambiar de rama con cambios que chocan se bloquea', () => {
  const s = repo();
  sh(s, 'git branch otra && git switch otra && echo "x" >> vida.txt && git commit -am "x" && git switch main');
  s.files['vida.txt'] += 'local\n';
  const r = sh(s, 'git switch otra');
  assert.equal(r.ok, false);
  assert.match(r.text, /serían sobrescritos/);
});

test('checkout a un commit deja HEAD desacoplada', () => {
  const s = repo();
  const first = G.headId(s);
  sh(s, 'echo "x" >> vida.txt && git commit -am "x"');
  const r = sh(s, `git checkout ${first.slice(0, 7)}`);
  assert.match(r.text, /HEAD desacoplada/);
  assert.equal(s.HEAD.type, 'detached');
  assert.match(sh(s, 'git status').text, /HEAD desacoplada en/);
  sh(s, 'git switch main');
  assert.equal(G.branchName(s), 'main');
});

test('merge fast-forward', () => {
  const s = repo();
  sh(s, 'git switch -c erratas && echo "fe de erratas" >> vida.txt && git commit -am "Erratas" && git switch main');
  const r = sh(s, 'git merge erratas');
  assert.match(r.text, /Fast-forward/);
  assert.equal(G.headId(s), s.refs.heads.erratas);
});

test('merge de tres bandas sin conflicto', () => {
  const s = repo();
  sh(s, 'git switch -c coplas && echo "Recuerde el alma dormida" > coplas.txt && git add . && git commit -m "Coplas" && git switch main');
  s.files['vida.txt'] = s.files['vida.txt'].replace('frenesí', 'FRENESÍ');
  sh(s, 'git commit -am "Énfasis"');
  const r = sh(s, 'git merge coplas');
  assert.ok(r.ok, r.text);
  assert.match(r.text, /estrategia 'ort'/);
  const c = s.objects[G.headId(s)];
  assert.equal(c.parents.length, 2);
  assert.ok('coplas.txt' in s.files);
  assert.match(s.files['vida.txt'], /FRENESÍ/);
});

test('merge con conflicto, resolución y commit', () => {
  const s = repo();
  sh(s, 'git switch -c moderniza');
  s.files['quijote.txt'] = s.files['quijote.txt'].replace('lantejas', 'lentejas');
  sh(s, 'git commit -am "Moderniza" && git switch main');
  s.files['quijote.txt'] = s.files['quijote.txt'].replace('lantejas los viernes', 'lantejas (sic) los viernes');
  sh(s, 'git commit -am "Sic"');
  const r = sh(s, 'git merge moderniza');
  assert.equal(r.ok, true);
  assert.match(r.text, /CONFLICTO/);
  assert.deepEqual(s.merge.conflicts, ['quijote.txt']);
  assert.match(s.files['quijote.txt'], /^<<<<<<< HEAD\nlantejas \(sic\) los viernes,\n=======\nlentejas los viernes,\n>>>>>>> moderniza$/m);
  assert.match(sh(s, 'git status').text, /ambos modificados/);
  assert.equal(sh(s, 'git commit -m "x"').ok, false);
  assert.equal(sh(s, 'git switch moderniza').ok, false);
  s.files['quijote.txt'] = s.files['quijote.txt'].replace(/<<<<<<< HEAD\n.*\n=======\n(.*)\n>>>>>>> moderniza\n/, '$1\n');
  sh(s, 'git add quijote.txt');
  const c = sh(s, 'git commit');
  assert.ok(c.ok, c.text);
  assert.equal(s.merge, null);
  assert.equal(s.objects[G.headId(s)].parents.length, 2);
  assert.match(s.objects[G.headId(s)].message, /Merge branch 'moderniza'/);
});

test('merge --abort deshace la fusión', () => {
  const s = repo();
  const orig = s.files['quijote.txt'];
  sh(s, 'git switch -c b');
  s.files['quijote.txt'] = orig.replace('Mancha', 'MANCHA');
  sh(s, 'git commit -am "b" && git switch main');
  s.files['quijote.txt'] = orig.replace('Mancha', 'Manchuela');
  sh(s, 'git commit -am "a"');
  sh(s, 'git merge b');
  assert.ok(s.merge);
  sh(s, 'git merge --abort');
  assert.equal(s.merge, null);
  assert.match(s.files['quijote.txt'], /Manchuela/);
  assert.equal(G.status(s).unstaged.length, 0);
});

test('merge3: cambios en líneas distintas se combinan solos', () => {
  const base = 'a\nb\nc\nd\ne\n';
  const r = G.merge3(base, 'A\nb\nc\nd\ne\n', 'a\nb\nc\nd\nE\n', 'HEAD', 'x');
  assert.equal(r.conflict, false);
  assert.equal(r.content, 'A\nb\nc\nd\nE\n');
});

test('revert crea un commit inverso', () => {
  const s = repo();
  const orig = s.files['vida.txt'];
  sh(s, 'echo "error" >> vida.txt && git commit -am "Error"');
  const r = sh(s, 'git revert HEAD');
  assert.ok(r.ok, r.text);
  assert.equal(s.files['vida.txt'], orig);
  assert.match(s.objects[G.headId(s)].message, /^Revert "Error"/);
});

test('stash, stash list y stash pop', () => {
  const s = repo();
  s.files['vida.txt'] += 'cambio\n';
  sh(s, 'git stash');
  assert.equal(G.status(s).unstaged.length, 0);
  assert.match(sh(s, 'git stash list').text, /stash@\{0\}: WIP on main/);
  sh(s, 'git stash pop');
  assert.match(s.files['vida.txt'], /cambio\n$/);
  assert.equal(s.stash.length, 0);
});

test('amend sustituye el último commit', () => {
  const s = repo();
  const old = G.headId(s);
  sh(s, 'git commit --amend -m "Inicio (corregido)"');
  assert.notEqual(G.headId(s), old);
  assert.equal(s.objects[G.headId(s)].parents.length, 0);
  assert.equal(s.objects[G.headId(s)].message, 'Inicio (corregido)');
});

test('blame atribuye cada línea a su commit', () => {
  const s = repo();
  const first = G.headId(s).slice(0, 7);
  sh(s, 'echo "nueva" >> vida.txt && git commit -am "Nueva"');
  const second = G.headId(s).slice(0, 7);
  const lines = sh(s, 'git blame vida.txt').text.split('\n');
  assert.ok(lines[0].startsWith(first));
  assert.ok(lines[lines.length - 1].startsWith(second));
});

test('rm, mv y clean', () => {
  const s = repo();
  sh(s, 'git mv vida.txt sueño.txt');
  assert.ok('sueño.txt' in s.index && !('vida.txt' in s.index));
  sh(s, 'git rm --cached sueño.txt');
  assert.ok('sueño.txt' in s.files && !('sueño.txt' in s.index));
  assert.equal(sh(s, 'git clean').ok, false);
  sh(s, 'git clean -f');
  assert.ok(!('sueño.txt' in s.files));
});

test('Ayuda, errores de escritura y comandos de shell', () => {
  const s = repo();
  assert.match(sh(s, 'git comit -m x').text, /El comando más similar es\n\tcommit/);
  assert.match(sh(s, 'commit -m x').text, /orden no encontrada/);
  assert.match(sh(s, 'git rebase -i main').text, /no está disponible en el simulador/);
  assert.match(sh(s, 'git commit -h').text, /git commit -m/);
  assert.match(sh(s, 'ls').text, /quijote\.txt/);
  assert.equal(sh(s, 'cat vida.txt').text + '\n', T.vida);
  assert.equal(sh(s, 'rm -rf .git').ok, false);
  sh(s, 'echo "hola mundo" > hola.txt');
  assert.equal(s.files['hola.txt'], 'hola mundo\n');
  assert.deepEqual(sh(s, 'edit hola.txt').actions, [{ type: 'edit', path: 'hola.txt' }]);
});

test('log --oneline --all y --graph', () => {
  const s = repo();
  sh(s, 'git switch -c b && echo x >> vida.txt && git commit -am "B" && git switch main');
  const r = sh(s, 'git log --oneline --all --graph');
  assert.match(r.text, /\(HEAD -> main\) Inicio/);
  assert.match(r.text, /\(b\) B/);
});

test('Autocompletado', () => {
  const s = repo();
  assert.deepEqual(G.complete(s, 'git com').matches, ['commit']);
  assert.deepEqual(G.complete(s, 'git add qu').matches, ['quijote.txt']);
});

/* ── v2: cherry-pick, rebase y remotos ── */
const branchy = () => G.script(repo(), [
  'git switch -c rama', 'echo "uno" > a.txt', 'git add a.txt', 'git commit -m "A"',
  'echo "dos" > b.txt', 'git add b.txt', 'git commit -m "B"',
  'git switch main', 'echo "tres" > c.txt', 'git add c.txt', 'git commit -m "C"',
]);
const msgOf = (s, rev) => s.objects[G.resolve(s, rev)].message;

test('cherry-pick copia un commit con otro hash y el mismo autor', () => {
  const s = branchy();
  sh(s, 'git config user.name Otra');
  const orig = G.resolve(s, 'rama~1');
  const r = sh(s, 'git cherry-pick rama~1');
  assert.ok(r.ok, r.text);
  const id = G.headId(s);
  assert.notEqual(id, orig);
  assert.equal(s.objects[id].message, 'A');
  assert.equal(s.objects[id].author, 'Estudiante');
  assert.ok('a.txt' in s.files && !('b.txt' in s.files));
  assert.equal(s.objects[id].parents[0], G.resolve(s, 'HEAD~1'));
});

test('cherry-pick con conflicto: --continue y --abort', () => {
  const s = G.script(repo(), [
    'git switch -c otra', s => { s.files['quijote.txt'] = 'versión otra\n'; }, 'git commit -am "Otra"',
    'git switch main', s => { s.files['quijote.txt'] = 'versión main\n'; }, 'git commit -am "Main"',
  ]);
  const head = G.headId(s);
  let r = sh(s, 'git cherry-pick otra');
  assert.match(r.text, /CONFLICTO/);
  assert.equal(s.merge.kind, 'cherry-pick');
  assert.match(sh(s, 'git status').text, /haciendo cherry-pick/);
  assert.match(sh(s, 'git cherry-pick --continue').text, /necesita fusión/);
  sh(s, 'git cherry-pick --abort');
  assert.equal(G.headId(s), head);
  assert.equal(s.merge, null);
  sh(s, 'git cherry-pick otra');
  s.files['quijote.txt'] = 'resuelto\n';
  sh(s, 'git add quijote.txt');
  r = sh(s, 'git cherry-pick --continue');
  assert.ok(r.ok, r.text);
  assert.equal(msgOf(s, 'HEAD'), 'Otra');
  assert.equal(s.merge, null);
});

test('rebase recoloca los commits encima de otra rama', () => {
  const s = branchy();
  sh(s, 'git switch rama');
  const old = G.headId(s);
  const r = sh(s, 'git rebase main');
  assert.ok(r.ok, r.text);
  assert.match(r.text, /Rebase aplicado satisfactoriamente y actualizado refs\/heads\/rama/);
  assert.equal(G.branchName(s), 'rama');
  assert.notEqual(G.headId(s), old);
  assert.equal(msgOf(s, 'HEAD'), 'B');
  assert.equal(msgOf(s, 'HEAD~1'), 'A');
  assert.equal(G.resolve(s, 'HEAD~2'), s.refs.heads.main);
  assert.ok(['a.txt', 'b.txt', 'c.txt'].every(f => f in s.files));
  assert.match(sh(s, 'git rebase main').text, /está actualizada/);
  sh(s, 'git switch main');
  assert.match(sh(s, 'git merge rama').text, /Fast-forward/);
  assert.match(s.reflog.map(e => e.msg).join('\n'), /rebase \(finish\)/);
});

test('rebase con conflicto: --continue termina y --abort deshace', () => {
  const mk = () => G.script(repo(), [
    'git switch -c rama', s => { s.files['quijote.txt'] = 'de la rama\n'; }, 'git commit -am "R1"',
    'echo "x" > x.txt', 'git add x.txt', 'git commit -m "R2"',
    'git switch main', s => { s.files['quijote.txt'] = 'de main\n'; }, 'git commit -am "M"', 'git switch rama',
  ]);
  let s = mk();
  const orig = G.headId(s);
  let r = sh(s, 'git rebase main');
  assert.match(r.text, /CONFLICTO/);
  assert.equal(s.HEAD.type, 'detached');
  assert.match(sh(s, 'git commit -m x').explain.join(' '), /rebase --continue/);
  sh(s, 'git rebase --abort');
  assert.equal(G.branchName(s), 'rama');
  assert.equal(G.headId(s), orig);
  assert.equal(s.files['quijote.txt'], 'de la rama\n');
  s = mk();
  sh(s, 'git rebase main');
  s.files['quijote.txt'] = 'las dos\n';
  sh(s, 'git add quijote.txt');
  r = sh(s, 'git rebase --continue');
  assert.ok(r.ok, r.text);
  assert.equal(G.branchName(s), 'rama');
  assert.deepEqual([msgOf(s, 'HEAD'), msgOf(s, 'HEAD~1'), msgOf(s, 'HEAD~2')], ['R2', 'R1', 'M']);
});

const URL = 'https://git.dojo/estudiante/dojo.git';
test('remote add + push -u + status con upstream', () => {
  const s = repo();
  assert.match(sh(s, 'git push').text, /No hay destino configurado/);
  sh(s, `git remote add origin ${URL}`);
  assert.match(sh(s, 'git remote -v').text, /origin\thttps:\/\/git\.dojo\/estudiante\/dojo\.git \(fetch\)/);
  assert.match(sh(s, 'git push').text, /no tiene una rama upstream/);
  const r = sh(s, 'git push -u origin main');
  assert.ok(r.ok, r.text);
  assert.match(r.text, /\* \[nueva rama\]\s+main\s+-> main/);
  assert.match(r.text, /rama 'main' configurada para rastrear 'origin\/main'/);
  assert.equal(s.server[URL].heads.main, G.headId(s));
  assert.equal(s.refs.remotes['origin/main'], G.headId(s));
  assert.match(sh(s, 'git status').text, /actualizada con 'origin\/main'/);
  sh(s, 'echo "más" >> quijote.txt && git commit -am "Más"');
  assert.match(sh(s, 'git status').text, /adelantada a 'origin\/main' por 1 commit\./);
  assert.match(sh(s, 'git log --oneline -n 2').text, /\(origin\/main\) Inicio/);
  assert.match(sh(s, 'git push').text, /\.\.[0-9a-f]{7}\s+main\s+-> main/);
  assert.match(sh(s, 'git push').text, /Todo actualizado/);
});

test('El compañero sube, fetch no toca tu rama, push se rechaza y pull lo arregla', () => {
  const s = G.script(repo(), [`git remote add origin ${URL}`, 'git push -u origin main']);
  const mine = G.headId(s);
  sh(s, 'colega');
  const theirs = s.server[URL].heads.main;
  assert.ok(!s.objects[theirs], 'el commit del compañero aún no está en local');
  let r = sh(s, 'git fetch');
  assert.match(r.text, /Desde https/);
  assert.equal(G.headId(s), mine);
  assert.equal(s.refs.remotes['origin/main'], theirs);
  assert.match(sh(s, 'git status').text, /detrás de 'origin\/main' por 1 commit/);
  sh(s, 'git reset --hard HEAD');
  // otro commit del compañero y uno nuestro: divergen
  sh(s, 'colega');
  sh(s, 'echo "mío" > mio.txt && git add mio.txt && git commit -m "Mío"');
  r = sh(s, 'git push');
  assert.equal(r.ok, false);
  assert.match(r.text, /\[rechazado\].*fetch first/);
  r = sh(s, 'git pull');
  assert.ok(r.ok, r.text);
  assert.equal(s.objects[G.headId(s)].parents.length, 2);
  assert.match(msgOf(s, 'HEAD'), /Merge branch 'main' of https/);
  assert.ok('notas.txt' in s.files && 'mio.txt' in s.files);
  r = sh(s, 'git push');
  assert.ok(r.ok, r.text);
  assert.equal(s.server[URL].heads.main, G.headId(s));
  assert.match(sh(s, 'git status').text, /actualizada con/);
});

test('pull --rebase deja la historia lineal', () => {
  const s = G.script(repo(), [`git remote add origin ${URL}`, 'git push -u origin main', 'colega',
    'echo "mío" > mio.txt', 'git add mio.txt', 'git commit -m "Mío"']);
  const r = sh(s, 'git pull --rebase');
  assert.ok(r.ok, r.text);
  assert.equal(s.objects[G.headId(s)].parents.length, 1);
  assert.equal(msgOf(s, 'HEAD'), 'Mío');
  assert.equal(G.resolve(s, 'HEAD~1'), s.refs.remotes['origin/main']);
});

test('clone, ramas remotas, switch automático y push --delete', () => {
  const srv = G.script(repo(), [`git remote add origin ${URL}`, 'git push -u origin main', 'colega rama idea']);
  const s = G.createState({ 'suelto.txt': 'x\n' });
  s.server = srv.server; s.seq = srv.seq; s.clock = srv.clock;
  assert.match(sh(s, 'git clone https://git.dojo/no-existe.git').text, /no encontrado/);
  const r = sh(s, `git clone ${URL}`);
  assert.ok(r.ok, r.text);
  assert.match(r.text, /Clonando en 'dojo'/);
  assert.equal(G.branchName(s), 'main');
  assert.equal(s.upstream.main, 'origin/main');
  assert.ok(!('suelto.txt' in s.files) && 'quijote.txt' in s.files);
  assert.match(sh(s, 'git branch -a').text, /remotes\/origin\/idea/);
  assert.match(sh(s, 'git branch -vv').text, /\[origin\/main\]/);
  const sw = sh(s, 'git switch idea');
  assert.match(sw.text, /configurada para rastrear 'origin\/idea'/);
  assert.equal(s.upstream.idea, 'origin/idea');
  assert.ok('notas.txt' in s.files);
  sh(s, 'git switch main');
  assert.match(sh(s, 'git push origin --delete idea').text, /\[eliminado\]/);
  assert.ok(!s.server[URL].heads.idea && !s.refs.remotes['origin/idea']);
  assert.match(sh(s, `git clone ${URL}`).text, /ya existe/);
});

test('push --tags no necesita que la rama actual tenga upstream', () => {
  const s = G.script(repo(), [`git remote add origin ${URL}`, 'git push -u origin main', 'git tag -a v1 -m "Uno"', 'git switch -c suelta']);
  const r = sh(s, 'git push --tags');
  assert.ok(r.ok, r.text);
  assert.equal(s.server[URL].tags.v1.target, s.refs.tags.v1.target);
  assert.match(sh(s, 'git push').text, /no tiene una rama upstream/);
});

test('Un estado de la v1 se actualiza sin perder nada', () => {
  const s = repo();
  delete s.refs.remotes; delete s.remotes; delete s.upstream; delete s.server;
  G.upgrade(s);
  assert.ok(sh(s, 'git status').ok);
  assert.ok(sh(s, `git remote add origin ${URL}`).ok);
});

let ok = 0;
for (const t of tests) {
  try { t.fn(); ok++; console.log('  ✓', t.name); }
  catch (e) { console.log('  ✗', t.name); console.log('    ', e.message.split('\n').join('\n     ')); process.exitCode = 1; }
}
console.log(`\n${ok}/${tests.length} pruebas superadas`);
