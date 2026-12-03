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
  const merged = s => !!G.headId(s) && s.objects[G.headId(s)].parents.length === 2;
  const findCommit = (s, msg) => Object.keys(s.objects).find(k => s.objects[k].type === 'commit' && s.objects[k].message === msg);

  const base = files => G.createState(files);
  const repo = (files, steps) => G.script(G.createState(files), ['git init', ...steps]);

  const RESOLVED = T.quijote.replace('lantejas los viernes', 'lentejas los viernes');
  const URL_MIO = 'https://git.dojo/estudiante/quijote.git';
  const URL_EQUIPO = 'https://git.dojo/equipo/clasicos.git';
  const serverHead = (s, url) => (s.server[url] ? s.server[url].heads.main || null : null);
  const remoteFor = (s, url) => Object.keys(s.remotes).find(n => s.remotes[n] === url);
  /** Una rama distinta de main con algún archivo que main no tiene (el nombre lo eliges tú). */
  const sideBranch = s => Object.keys(s.refs.heads).find(b => {
    if (b === 'main' || s.refs.heads[b] === s.refs.heads.main) return false;
    const main = G.treeOf(s, s.refs.heads.main);
    return Object.keys(G.treeOf(s, s.refs.heads[b])).some(p => !(p in main));
  });
  const newFileOf = (s, b) => { const main = G.treeOf(s, s.refs.heads.main); return Object.keys(G.treeOf(s, s.refs.heads[b])).filter(p => !(p in main)); };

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
        { text: 'Mira el estado con <code>git status</code>: verás quijote.txt «sin seguimiento»', look: true, check: (s, c) => ran(c, /^git status/) },
        { text: 'Pásalo a staging con <code>git add quijote.txt</code> y vuelve a mirar el estado', look: true, check: (s, c) => 'quijote.txt' in s.index && ran(c, /^git (status|add)/) },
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
        { text: 'Mira el cambio con <code>git diff</code>', look: true, check: (s, c) => ran(c, /^git diff(?!.*--(staged|cached))/) },
        { text: 'Pásalo a staging y compáralo con <code>git diff --staged</code>', look: true, check: (s, c) => ran(c, /^git diff.*--(staged|cached)/) && G.status(s).staged.length > 0 },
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
        { text: 'Mira el estado con <code>git status</code>: hay dos problemas', look: true, check: (s, c) => ran(c, /^git status/) },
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
        { text: 'Crea una rama: <code>git branch capitulo-2</code> (el nombre lo eliges tú)', check: s => Object.keys(s.refs.heads).some(b => b !== 'main') },
        { text: 'Cámbiate a ella: <code>git switch capitulo-2</code>', check: s => !!G.branchName(s) && G.branchName(s) !== 'main' },
        { text: 'Crea un archivo nuevo, por ejemplo <code>capitulo2.txt</code> (con <code>edit</code> o <code>echo "..." > capitulo2.txt</code>), añádelo y haz un commit', check: s => !!sideBranch(s) },
        { text: 'Vuelve a main con <code>git switch main</code> y comprueba con <code>ls</code> que el archivo nuevo no está', check: s => { const b = sideBranch(s); return !!b && G.branchName(s) === 'main' && newFileOf(s, b).every(p => !(p in s.files)); } },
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
        { text: 'Mira todas las ramas: <code>git log --oneline --all</code> (o fíjate en el grafo)', look: true, check: (s, c) => ran(c, /^git (log.*--all|branch)/) },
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
        { text: 'Intenta fusionar: <code>git merge moderniza</code>', check: s => !!s.merge || merged(s) },
        { text: 'Abre <code>edit quijote.txt</code>, deja la versión que prefieras y borra las líneas <code>&lt;&lt;&lt;&lt;&lt;&lt;&lt;</code>, <code>=======</code> y <code>&gt;&gt;&gt;&gt;&gt;&gt;&gt;</code>', check: s => (!!s.merge || merged(s)) && !G.MARKER.test(s.files['quijote.txt'] || '') },
        { text: 'Márcalo como resuelto: <code>git add quijote.txt</code>', check: s => (!!s.merge && s.merge.conflicts.length === 0) || merged(s) },
        { text: 'Termina la fusión con <code>git commit</code> (el mensaje ya está preparado)', check: s => !s.merge && merged(s) },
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
        { text: 'Busca el commit perdido: <code>git reflog</code>', look: true, check: (s, c) => ran(c, /^git reflog/) },
        { text: 'Recupéralo: <code>git reset --hard &lt;hash&gt;</code>, usando el hash de la línea <b>«commit: Añade las Coplas de Manrique»</b> del reflog (no el de la primera línea: ese es donde ya estás)', check: s => reach(s, G.headId(s)).has(findCommit(s, 'Añade las Coplas de Manrique')) },
        { text: 'Ahora deshaz ese último commit conservando sus cambios: <code>git reset --soft HEAD~1</code>', check: s => headMsg(s) === 'Firma de Calderón' && G.status(s).staged.some(x => x.p === 'coplas.txt') },
        { text: 'Vuelve a confirmarlo (con el mensaje que quieras) y fíjate en que el hash es distinto', check: s => 'coplas.txt' in headTree(s) && G.headId(s) !== findCommit(s, 'Añade las Coplas de Manrique') && reach(s, G.headId(s)).has(findCommit(s, 'Firma de Calderón')) },
      ],
      hints: [
        'En el grafo, el commit perdido sale atenuado: existe, pero ninguna rama llega a él.',
        'Copia el hash de la línea «commit: Añade las Coplas de Manrique» del reflog, no el de la primera línea (ese es donde estás ahora). Bastan los 7 primeros caracteres, sin los < >.',
        'Tras reset --soft, git status muestra coplas.txt en verde: los cambios siguen en staging.',
      ],
      solution: ['git reflog', 'git reset --hard HEAD@{1}', 'git reset --soft HEAD~1', 'git commit -m "Coplas de Jorge Manrique"'],
      outro: 'Moraleja: reset mueve la rama, nada más. --soft deja los cambios en staging, --mixed en tus archivos y --hard los descarta. Y si te equivocas, el reflog guarda el camino de vuelta (durante unos 90 días en un git real).',
    },
    {
      id: 'cherry-pick',
      icon: '🍒',
      title: 'Coger solo una cereza',
      concept: 'git cherry-pick',
      intro: [
        'En la rama <code>borrador</code> hay tres commits de pruebas. Uno corrige la errata «lantejas», y esa corrección la necesitas ya en <code>main</code>; los otros dos aún no están listos.',
        'Fusionar la rama entera te traería todo. <code>git cherry-pick</code> copia en tu rama solo los cambios del commit que elijas.',
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, [
        'git add .', 'git commit -m "Textos iniciales"',
        'git switch -c borrador', s => { s.files['vida-es-sueno.txt'] += '\n[Nota: ¿añadir el monólogo entero?]\n'; }, 'git commit -am "Prueba: nota al margen"',
        s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas → lentejas"',
        s => { s.files['coplas.txt'] = T.coplas; }, 'git add coplas.txt', 'git commit -m "Prueba: borrador de las Coplas"',
        'git switch main',
      ]),
      steps: [
        { text: 'Mira los commits de la otra rama: <code>git log --oneline borrador</code>', look: true, check: (s, c) => ran(c, /^git log.*(borrador|--all)/) },
        { text: 'Copia en main solo la corrección: <code>git cherry-pick &lt;hash&gt;</code>', check: s => { const t = G.contents(s, G.treeOf(s, s.refs.heads.main)); return /lentejas/.test(t['quijote.txt'] || '') && !('coplas.txt' in t) && !reach(s, s.refs.heads.main).has(findCommit(s, 'Corrige lantejas → lentejas')); } },
        { text: 'Compara: <code>git log --oneline --all</code>. El mismo cambio aparece dos veces, con dos hashes', look: true, check: (s, c) => ran(c, /^git log.*--all/) },
      ],
      hints: [
        'El commit que buscas se llama «Corrige lantejas → lentejas». Copia su hash: bastan los 7 primeros caracteres.',
        'También puedes nombrarlo por su posición: borrador~1 es el penúltimo commit de borrador.',
        'Si copias el que no era, git reset --hard HEAD~1 deshace la copia.',
      ],
      solution: ['git log --oneline borrador', 'git cherry-pick borrador~1', 'git log --oneline --all'],
      outro: 'La copia tiene el mismo mensaje, el mismo autor y los mismos cambios, pero otro hash, porque su padre es distinto: para git es otro commit. El original sigue en borrador. Cuando algún día fusiones esa rama, git verá que el cambio ya estaba y no dará guerra.',
    },
    {
      id: 'rebase',
      icon: '📏',
      title: 'Historia en línea recta',
      concept: 'git rebase',
      intro: [
        'Empezaste la rama <code>rima</code> para añadir un poema de Bécquer. Mientras tanto, <code>main</code> ha avanzado con dos commits.',
        'Con <code>git merge</code> tendrías un commit de fusión. Con <code>git rebase main</code>, git <b>copia</b> tus commits, uno a uno, encima del último de main, como si hubieras empezado la rama hoy. El resultado es una historia en línea recta.',
      ],
      setup: () => repo({ 'quijote.txt': T.quijote }, [
        'git add .', 'git commit -m "Capítulo I"',
        'git switch -c rima', s => { s.files['becquer.txt'] = T.becquer; }, 'git add becquer.txt', 'git commit -m "Añade la Rima XXI"',
        s => { s.files['becquer.txt'] += '\n— Gustavo Adolfo Bécquer\n'; }, 'git commit -am "Firma de Bécquer"',
        'git switch main', s => { s.files['coplas.txt'] = T.coplas; }, 'git add coplas.txt', 'git commit -m "Añade las Coplas"',
        s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"',
      ]),
      steps: [
        { text: 'Cámbiate a la rama: <code>git switch rima</code>', check: s => G.branchName(s) === 'rima' },
        { text: 'Recoloca sus commits encima de main: <code>git rebase main</code>', check: s => !s.merge && reach(s, s.refs.heads.rima).has(s.refs.heads.main) && s.objects[s.refs.heads.rima].parents.length === 1 && 'becquer.txt' in G.treeOf(s, s.refs.heads.rima) },
        { text: 'Vuelve a main y tráete la rama: <code>git switch main</code> y <code>git merge rima</code>', check: s => G.branchName(s) === 'main' && s.refs.heads.main === s.refs.heads.rima },
      ],
      hints: [
        'Mira el grafo antes y después del rebase: los commits de rima «saltan» encima de main y cambian de hash.',
        'Los commits originales no se borran: se quedan sin rama y aparecen atenuados. El reflog los recuerda.',
        'Después del rebase, main es ancestro de rima, así que el merge será un fast-forward: sin commit de fusión.',
      ],
      solution: ['git switch rima', 'git rebase main', 'git switch main', 'git merge rima'],
      outro: 'Historia lineal, sin commits de fusión. La regla de oro: haz rebase solo de commits que aún no has compartido. Si ya los subiste a un remoto, tus compañeros tendrían los originales y tú unas copias con otros hashes, y eso acaba en líos.',
    },
    {
      id: 'remoto',
      icon: '☁️',
      title: 'Sube tu trabajo',
      concept: 'git remote y git push',
      intro: [
        'Hasta ahora todo vivía en tu ordenador. Un <b>remoto</b> es otra copia del repositorio en un servidor (GitHub, GitLab...): desde ahí tu equipo descarga lo tuyo y tú lo suyo.',
        `En <code>${URL_MIO}</code> te espera un repositorio vacío. Vamos a conectarlo y a subir <code>main</code>.`,
      ],
      setup: () => {
        const s = repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, ['git add .', 'git commit -m "Textos iniciales"',
          s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"']);
        s.server[URL_MIO] = { objects: {}, heads: {}, tags: {}, head: null };
        return s;
      },
      steps: [
        { text: `Añade el remoto con el nombre origin: <code>git remote add origin ${URL_MIO}</code>`, check: s => !!remoteFor(s, URL_MIO) },
        { text: 'Sube main y enlázala con el remoto: <code>git push -u origin main</code>', check: s => !!serverHead(s, URL_MIO) && s.upstream.main === `${remoteFor(s, URL_MIO)}/main` },
        { text: 'Haz un cambio, confírmalo y súbelo con un simple <code>git push</code>', check: s => serverHead(s, URL_MIO) === s.refs.heads.main && reach(s, s.refs.heads.main).size >= 3 },
        { text: 'Comprueba con <code>git status</code> que tu rama está al día con origin/main', look: true, check: (s, c) => ran(c, /^git status/) && serverHead(s, URL_MIO) === s.refs.heads.main && reach(s, s.refs.heads.main).size >= 3 },
      ],
      hints: [
        'origin es solo el nombre corto que, por convenio, se da al remoto principal.',
        'La -u de push enlaza tu main con origin/main: a partir de ahí, git push y git pull saben adónde ir sin decírselo.',
        'Para el tercer paso: echo "Una línea más" >> quijote.txt, luego git commit -am "Una línea más" y git push.',
      ],
      solution: [`git remote add origin ${URL_MIO}`, 'git push -u origin main', 'echo "Una línea más" >> quijote.txt', 'git commit -am "Una línea más"', 'git push', 'git status'],
      outro: 'En el grafo, la etiqueta origin/main marca dónde estaba main en el remoto la última vez que hablaste con él. Es la idea que tu repositorio tiene del remoto, y solo se actualiza con push, fetch o pull.',
    },
    {
      id: 'equipo',
      icon: '🤝',
      title: 'Trabajo en equipo',
      concept: 'clone, fetch, pull y push rechazado',
      intro: [
        `Te unes a un proyecto: el repositorio del equipo está en <code>${URL_EQUIPO}</code>. Primero lo clonas; luego, mientras tú trabajas, tu colega Alex sube un cambio.`,
        'Cuando intentes subir lo tuyo, git se negará: el remoto tiene trabajo que tú no tienes. Hay que traerlo e integrarlo primero, y para eso está <code>git pull</code> (<code>fetch</code> + <code>merge</code>).',
      ],
      setup: () => {
        const team = repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, ['git add .', 'git commit -m "Textos iniciales"',
          `git remote add origin ${URL_EQUIPO}`, 'git push -u origin main', 'colega']);
        const s = base({});
        Object.assign(s, { server: team.server, seq: team.seq, clock: team.clock });
        return s;
      },
      steps: [
        { text: `Clona el repositorio: <code>git clone ${URL_EQUIPO}</code>`, check: s => s.remotes.origin === URL_EQUIPO && !!G.headId(s) },
        { text: 'Haz tu aportación: cambia algún texto y haz un commit', check: s => !!s.refs.remotes['origin/main'] && G.aheadBehind(s, s.refs.heads.main, s.refs.remotes['origin/main']).ahead > 0 },
        { text: 'Mientras tanto, Alex sube otro cambio: escribe <code>colega</code>', check: s => (s.server[URL_EQUIPO].mates || 0) > 1 },
        { text: 'Intenta subir lo tuyo con <code>git push</code>: verás que lo rechaza', look: true, check: (s, c) => ran(c, /^git push/) },
        { text: 'Trae e integra lo de Alex: <code>git pull</code>', check: s => (s.server[URL_EQUIPO].mates || 0) > 1 && reach(s, s.refs.heads.main).has(serverHead(s, URL_EQUIPO)) },
        { text: 'Ahora sí: <code>git push</code>', check: s => (s.server[URL_EQUIPO].mates || 0) > 1 && serverHead(s, URL_EQUIPO) === s.refs.heads.main && !s.merge },
      ],
      hints: [
        'Después del clone, tu main ya está enlazada con origin/main: no hace falta -u.',
        'Alex solo toca notas.txt; si tú cambias otro archivo, el pull no tendrá conflictos.',
        'git pull = git fetch + git merge. Si quieres verlo por partes: git fetch, mira el grafo y luego git merge origin/main.',
      ],
      solution: [`git clone ${URL_EQUIPO}`, 'echo "Hecho por todo el equipo." >> quijote.txt', 'git commit -am "Añade una línea"', 'colega', '!git push', 'git pull', 'git push'],
      outro: 'Así es el día a día en equipo: pull antes de empezar, commits pequeños y push al terminar. Si push se queja, no lo fuerces: haz pull, revisa lo que llega y vuelve a subir. --force machacaría el trabajo de tus compañeros.',
    },
  ];

  /**
   * Marca los pasos completados. Van en orden, pero sin atascarse: si se cumple un paso posterior que
   * comprueba el estado del repositorio (no uno de «mira con...», marcados con look), los anteriores
   * cuentan como hechos, porque has llegado al mismo sitio por otro camino.
   */
  function evaluate(m, s, ctx, done) {
    const out = m.steps.map((_, i) => !!done[i]);
    const pass = i => { try { return !!m.steps[i].check(s, ctx); } catch { return false; } };
    for (let i = m.steps.length - 1; i > 0; i--) {
      if (out[i]) break;
      if (!m.steps[i].look && out.slice(0, i).includes(false) && pass(i)) { out.fill(true, 0, i + 1); break; }
    }
    for (let i = 0; i < m.steps.length; i++) {
      if (out[i]) continue;
      if (i > 0 && !out[i - 1]) break;
      if (!pass(i)) break;
      out[i] = true;
    }
    return out;
  }
  const splitCmds = line => line.split(/&&|;/).map(x => x.trim()).filter(Boolean);

  return { missions, evaluate, splitCmds, commits };
});
