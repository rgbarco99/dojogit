/* Dojo.git — misiones: escenario inicial, pasos que se comprueban solos y pistas. Sin DOM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./git.js'), require('./texts.js'));
  else root.GitMissions = factory(root.GitSim, root.GitTexts);
})(typeof self !== 'undefined' ? self : this, function (G, T) {
  'use strict';

  /* ── Utilidades para las comprobaciones ── */
  // ctx.last: la última línea ejecutada (dividida por && en ctx.lastCmds)
  const ran = (ctx, re) => ctx.lastCmds.some(c => re.test(c));
  const headTree = s => G.contents(s, G.treeOf(s, G.headId(s)));
  const commits = s => Object.values(s.objects).filter(o => o.type === 'commit');
  const reach = (s, id) => (id ? G.ancestors(s, id) : new Set());
  const headMsg = s => (G.headId(s) ? s.objects[G.headId(s)].message : '');
  const findCommit = (s, msg) => Object.keys(s.objects).find(k => s.objects[k].type === 'commit' && s.objects[k].message === msg);

  const base = files => G.createState(files);
  const repo = (files, steps) => G.script(G.createState(files), ['git init', ...steps]);

  const RESOLVED = T.quijote.replace('lantejas los viernes', 'lentejas los viernes');

  const missions = [
    {
      id: 'primer-commit',
      icon: '🌱',
      title: 'Tu primer commit',
      concept: 'Repositorio, staging y commit',
      intro: [
        'Git guarda <b>fotos</b> (commits) de tus archivos para que puedas volver atrás cuando quieras.',
        'Antes de hacer una foto, eliges qué entra en ella: lo pasas al <b>área de staging</b> con <code>git add</code>. Así, un archivo vive en tres sitios: el <b>directorio de trabajo</b> (lo que editas), <b>staging</b> (lo que irá en la próxima foto) y el <b>repositorio</b> (las fotos ya hechas).',
        'Tienes el primer capítulo del <i>Quijote</i> en <code>quijote.txt</code>, pero aún no hay repositorio. Vamos a crearlo.',
      ],
      setup: () => base({ 'quijote.txt': T.quijote }),
      steps: [
        { text: 'Crea el repositorio con <code>git init</code>', check: s => s.initialized },
        { text: 'Mira el estado con <code>git status</code>: verás quijote.txt «sin seguimiento»', check: (s, c) => ran(c, /^git status/) },
        { text: 'Pásalo a staging con <code>git add quijote.txt</code> y vuelve a mirar el estado', check: (s, c) => 'quijote.txt' in s.index && ran(c, /^git (status|add)/) },
        { text: 'Haz la foto: <code>git commit -m "Primer capítulo"</code>', check: s => 'quijote.txt' in headTree(s) },
      ],
      hints: [
        'Escribe los comandos tal cual en la consola, uno detrás de otro.',
        'Fíjate en el panel de las tres áreas: el archivo pasa de «Trabajo» a «Staging» y de ahí al «Repositorio».',
        'Si te equivocas con el mensaje del commit no pasa nada: cualquier mensaje vale.',
      ],
      solution: ['git init', 'git status', 'git add quijote.txt', 'git commit -m "Primer capítulo"'],
      outro: 'Ya tienes un historial. En el grafo aparece tu commit con la etiqueta <b>main</b> (la rama) y <b>HEAD</b> («estás aquí»). Su hash es una huella única de su contenido, autor, fecha y mensaje.',
    },
    {
      id: 'diferencias',
      icon: '🔍',
      title: 'Ver las diferencias',
      concept: 'git diff y git diff --staged',
      intro: [
        'Cervantes escribió «lantejas», que hoy decimos «lentejas». Vamos a modernizarlo y a ver cómo git sigue cada cambio.',
        '<code>git diff</code> compara tu directorio de trabajo con staging. <code>git diff --staged</code> compara staging con el último commit. Juntos te dicen exactamente qué has tocado y qué vas a guardar.',
      ],
      setup: () => repo({ 'quijote.txt': T.quijote }, ['git add .', 'git commit -m "Primer capítulo"']),
      steps: [
        { text: 'Abre el archivo con <code>edit quijote.txt</code> y cambia «lantejas» por «lentejas»', check: s => /lentejas/.test(s.files['quijote.txt'] || '') || /lentejas/.test(headTree(s)['quijote.txt'] || '') },
        { text: 'Mira el cambio con <code>git diff</code>', check: (s, c) => ran(c, /^git diff(?!.*--(staged|cached))/) },
        { text: 'Pásalo a staging y compáralo con <code>git diff --staged</code>', check: (s, c) => ran(c, /^git diff.*--(staged|cached)/) && G.status(s).staged.length > 0 },
        { text: 'Guárdalo con un commit', check: s => /lentejas/.test(headTree(s)['quijote.txt'] || '') },
      ],
      hints: [
        'En el editor, busca la línea 7. Guarda con el botón o con Ctrl+S.',
        'Después de git add, git diff ya no enseña nada: el cambio está en staging. Para verlo usa git diff --staged.',
        'Las líneas con «-» (rojo) son lo que sale; las de «+» (verde), lo que entra.',
      ],
      solution: [
        s => { s.files['quijote.txt'] = RESOLVED; },
        'git diff', 'git add quijote.txt', 'git diff --staged', 'git commit -m "Moderniza la ortografía"',
      ],
      outro: 'Ahora tienes dos commits. Pulsa sobre cualquiera en el grafo para ver qué cambió: git no guarda solo la diferencia, sino una foto completa en cada commit, y calcula el diff al vuelo.',
    },
    {
      id: 'deshacer',
      icon: '↩️',
      title: 'Deshacer sin miedo',
      concept: 'git restore y git restore --staged',
      intro: [
        'Un desastre: alguien ha machacado <code>quijote.txt</code> y, además, ha añadido a staging un <code>borrador.txt</code> que no debía ir en el próximo commit.',
        'Mientras algo no esté en un commit puedes deshacerlo con <code>git restore</code>: sin opciones recupera el archivo tal y como está en staging; con <code>--staged</code> lo saca de staging sin tocar tus cambios.',
      ],
      setup: () => {
        const s = repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, ['git add .', 'git commit -m "Textos iniciales"']);
        s.files['quijote.txt'] = '¡Ay! Borré medio capítulo sin querer.\n';
        s.files['borrador.txt'] = 'Ideas sueltas que aún no quiero guardar.\n';
        return G.script(s, ['git add borrador.txt']);
      },
      steps: [
        { text: 'Mira el estado con <code>git status</code>: hay dos problemas', check: (s, c) => ran(c, /^git status/) },
        { text: 'Saca borrador.txt de staging, sin borrarlo: <code>git restore --staged borrador.txt</code>', check: s => !('borrador.txt' in s.index) && 'borrador.txt' in s.files },
        { text: 'Recupera quijote.txt: <code>git restore quijote.txt</code>', check: s => s.files['quijote.txt'] === headTree(s)['quijote.txt'] && !('borrador.txt' in s.index) },
      ],
      hints: [
        'git status te sugiere el comando exacto debajo de cada sección.',
        'Puedes hacer cat quijote.txt para ver el desastre antes y después.',
        'Ojo: git restore sin --staged descarta los cambios de verdad. Aquí es lo que queremos, pero úsalo con cuidado.',
      ],
      solution: ['git status', 'git restore --staged borrador.txt', 'git restore quijote.txt'],
      outro: 'borrador.txt sigue en tu disco, pero fuera de staging: el próximo commit no lo incluirá. Y quijote.txt ha vuelto a su versión guardada. Lo que nunca llegó a un commit, en cambio, no se puede recuperar.',
    },
    {
      id: 'ramas',
      icon: '🌿',
      title: 'Ramas: universos paralelos',
      concept: 'git branch y git switch',
      intro: [
        'Una <b>rama</b> es solo una etiqueta que apunta a un commit. Crearla cuesta nada y te deja trabajar en algo sin tocar <code>main</code>.',
        '<b>HEAD</b> marca la rama en la que estás. Al hacer commit, la rama a la que apunta HEAD avanza; las demás se quedan donde estaban.',
        'Vamos a empezar el capítulo 2 en su propia rama.',
      ],
      setup: () => repo({ 'quijote.txt': T.quijote }, ['git add .', 'git commit -m "Capítulo I"', s => { s.files['coplas.txt'] = T.coplas; }, 'git add coplas.txt', 'git commit -m "Añade las Coplas de Manrique"']),
      steps: [
        { text: 'Crea una rama: <code>git branch capitulo-2</code>', check: s => !!s.refs.heads['capitulo-2'] },
        { text: 'Cámbiate a ella: <code>git switch capitulo-2</code>', check: s => G.branchName(s) === 'capitulo-2' },
        { text: 'Crea <code>capitulo2.txt</code> (con <code>edit</code> o <code>echo "..." > capitulo2.txt</code>), añádelo y haz un commit', check: s => { const c = s.refs.heads['capitulo-2']; return !!c && c !== s.refs.heads.main && 'capitulo2.txt' in G.treeOf(s, c); } },
        { text: 'Vuelve a main con <code>git switch main</code> y comprueba con <code>ls</code> que capitulo2.txt no está', check: s => G.branchName(s) === 'main' && !('capitulo2.txt' in s.files) },
      ],
      hints: [
        'Mira el grafo después de cada paso: verás moverse la etiqueta HEAD.',
        'Un atajo para crear y cambiarte a la vez: git switch -c capitulo-2.',
        'Al volver a main, tus archivos se ponen como en el último commit de main. capitulo2.txt no se ha perdido: está en la otra rama.',
      ],
      solution: ['git branch capitulo-2', 'git switch capitulo-2', 'echo "Hechas, pues, estas prevenciones," > capitulo2.txt', 'git add capitulo2.txt', 'git commit -m "Empieza el capítulo II"', 'git switch main', 'ls'],
      outro: 'Las dos ramas comparten historia hasta el punto en que se separaron. main no sabe nada de capitulo2.txt, y así puede seguir avanzando por su lado.',
    },
    {
      id: 'fusionar',
      icon: '🔀',
      title: 'Fusionar ramas',
      concept: 'git merge: fast-forward y tres bandas',
      intro: [
        'Hay dos ramas listas para unir a <code>main</code>: <code>erratas</code> corrige el <i>Quijote</i> y <code>coplas</code> añade un poema.',
        'Si main no ha avanzado desde que nació la rama, git solo tiene que mover la etiqueta: es un <b>fast-forward</b>. Si las dos han avanzado, crea un <b>commit de fusión</b> con dos padres.',
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, [
        'git add .', 'git commit -m "Textos iniciales"',
        'git switch -c erratas', s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"',
        'git switch main', 'git switch -c coplas', s => { s.files['coplas.txt'] = T.coplas; }, 'git add coplas.txt', 'git commit -m "Añade las Coplas"',
        'git switch main',
      ]),
      steps: [
        { text: 'Mira todas las ramas: <code>git log --oneline --all</code> (o fíjate en el grafo)', check: (s, c) => ran(c, /^git (log.*--all|branch)/) },
        { text: 'Trae erratas: <code>git merge erratas</code> (será un fast-forward)', check: s => reach(s, s.refs.heads.main).has(s.refs.heads.erratas) },
        { text: 'Trae coplas: <code>git merge coplas</code> (ahora sí hará falta un commit de fusión)', check: s => reach(s, s.refs.heads.main).has(s.refs.heads.coplas) && !s.merge },
      ],
      hints: [
        'Asegúrate de estar en main (git status te lo dice): merge trae la otra rama a la actual.',
        'Tras el primer merge, main ha avanzado; ya no es ancestro de coplas, así que el segundo no puede ser fast-forward.',
        'Pulsa en el commit de fusión del grafo: tiene dos padres.',
      ],
      solution: ['git log --oneline --all', 'git merge erratas', 'git merge coplas'],
      outro: 'En el primer merge main solo se adelantó. En el segundo, git comparó ambas ramas con su ancestro común y combinó los cambios de las dos en un commit nuevo. Como tocaban archivos distintos, no hubo conflicto.',
    },
    {
      id: 'conflicto',
      icon: '⚔️',
      title: 'Resolver un conflicto',
      concept: 'Conflictos de fusión',
      intro: [
        'Dos editores han tocado la <b>misma línea</b> del <i>Quijote</i>: en <code>main</code> alguien ha escrito «lantejas (sic)» para respetar el original, y en la rama <code>moderniza</code> otra persona la ha cambiado por «lentejas».',
        'Git no puede adivinar cuál quieres. Cuando fusiones, marcará el conflicto en el archivo y te tocará decidir.',
      ],
      setup: () => repo({ 'quijote.txt': T.quijote }, [
        'git add .', 'git commit -m "Capítulo I"',
        'git switch -c moderniza', s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Moderniza: lentejas"',
        'git switch main', s => { s.files['quijote.txt'] = T.quijote.replace('lantejas los viernes', 'lantejas (sic) los viernes'); }, 'git commit -am "Respeta el original: (sic)"',
      ]),
      steps: [
        { text: 'Intenta fusionar: <code>git merge moderniza</code>', check: s => !!s.merge || (G.headId(s) && s.objects[G.headId(s)].parents.length === 2) },
        { text: 'Abre <code>edit quijote.txt</code>, deja la versión que prefieras y borra las líneas <code>&lt;&lt;&lt;&lt;&lt;&lt;&lt;</code>, <code>=======</code> y <code>&gt;&gt;&gt;&gt;&gt;&gt;&gt;</code>', check: s => !G.MARKER.test(s.files['quijote.txt'] || '') },
        { text: 'Márcalo como resuelto: <code>git add quijote.txt</code>', check: s => !s.merge || s.merge.conflicts.length === 0 },
        { text: 'Termina la fusión con <code>git commit</code> (el mensaje ya está preparado)', check: s => !s.merge && s.objects[G.headId(s)].parents.length === 2 },
      ],
      hints: [
        'Entre <<<<<<< HEAD y ======= está tu versión (main). Entre ======= y >>>>>>> moderniza, la de la otra rama.',
        'Puedes quedarte con una, con la otra o escribir una tercera. Lo único obligatorio es quitar los marcadores.',
        'Si te lías, git merge --abort lo deja todo como antes de fusionar.',
      ],
      solution: ['git merge moderniza', s => { s.files['quijote.txt'] = RESOLVED; }, 'git add quijote.txt', 'git commit'],
      outro: 'Un conflicto no es un error: es git preguntándote. El commit de fusión guarda tu decisión, y el historial conserva las dos versiones originales por si algún día quieres revisarlas.',
    },
    {
      id: 'commit-perdido',
      icon: '🕵️',
      title: 'El commit perdido',
      concept: 'git reset y git reflog',
      intro: [
        'Alguien ha hecho <code>git reset --hard HEAD~1</code> y el commit que añadía las <i>Coplas</i> de Manrique ha desaparecido de <code>main</code>.',
        '¿Desaparecido? En git casi nada se pierde: <b>reflog</b> es el diario de todo lo que ha hecho HEAD, con los hashes de cada paso.',
        'Después, aprenderás a deshacer un commit <b>sin</b> perder sus cambios con <code>reset --soft</code>.',
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, [
        'git add .', 'git commit -m "Textos iniciales"',
        s => { s.files['vida-es-sueno.txt'] += '\n— Calderón de la Barca\n'; }, 'git commit -am "Firma de Calderón"',
        s => { s.files['coplas.txt'] = T.coplas; }, 'git add coplas.txt', 'git commit -m "Añade las Coplas de Manrique"',
        'git reset --hard HEAD~1',
      ]),
      steps: [
        { text: 'Busca el commit perdido: <code>git reflog</code>', check: (s, c) => ran(c, /^git reflog/) },
        { text: 'Recupéralo: <code>git reset --hard &lt;hash&gt;</code> (o <code>HEAD@{1}</code>)', check: s => reach(s, G.headId(s)).has(findCommit(s, 'Añade las Coplas de Manrique')) },
        { text: 'Ahora deshaz ese último commit conservando sus cambios: <code>git reset --soft HEAD~1</code>', check: s => headMsg(s) === 'Firma de Calderón' && G.status(s).staged.some(x => x.p === 'coplas.txt') },
        { text: 'Vuelve a confirmarlo con otro mensaje y fíjate en que el hash es distinto', check: s => 'coplas.txt' in headTree(s) && headMsg(s) !== 'Añade las Coplas de Manrique' },
      ],
      hints: [
        'En el grafo, el commit perdido sale atenuado: existe, pero ninguna rama llega a él.',
        'Copia el hash de la línea «commit: Añade las Coplas de Manrique» del reflog. Bastan los 7 primeros caracteres.',
        'Tras reset --soft, git status muestra coplas.txt en verde: los cambios siguen en staging.',
      ],
      solution: ['git reflog', 'git reset --hard HEAD@{1}', 'git reset --soft HEAD~1', 'git commit -m "Coplas de Jorge Manrique"'],
      outro: 'Moraleja: reset mueve la rama, nada más. --soft deja los cambios en staging, --mixed en tus archivos y --hard los descarta. Y si te equivocas, el reflog guarda el camino de vuelta (durante unos 90 días en un git real).',
    },
  ];

  /** Marca los pasos completados, en orden: un paso solo cuenta si el anterior ya está hecho. */
  function evaluate(m, s, ctx, done) {
    const out = done.slice();
    for (let i = 0; i < m.steps.length; i++) {
      if (out[i]) continue;
      if (i > 0 && !out[i - 1]) break;
      let ok = false;
      try { ok = !!m.steps[i].check(s, ctx); } catch { ok = false; }
      if (!ok) break;
      out[i] = true;
    }
    return out;
  }
  const splitCmds = line => line.split(/&&|;/).map(x => x.trim()).filter(Boolean);

  return { missions, evaluate, splitCmds, commits };
});
