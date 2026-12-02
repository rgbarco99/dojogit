/* Dojo.git — modo examen: situaciones reales, ordenadas de menor a mayor dificultad.
   Cada ejercicio describe el problema y lo que se espera conseguir, pero no cómo: se comprueba el resultado, no los comandos. Sin DOM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./git.js'), require('./texts.js'));
  else root.GitExam = factory(root.GitSim, root.GitTexts);
})(typeof self !== 'undefined' ? self : this, function (G, T) {
  'use strict';

  /* ── Utilidades ── */
  const URL = 'https://git.dojo/editorial/clasicos.git';
  const base = files => G.createState(files);
  const repo = (files, steps) => G.script(G.createState(files), ['git init', ...steps]);
  const tree = (s, ref) => { const id = ref ? G.tryResolve(s, ref) : G.headId(s); return id ? G.contents(s, G.treeOf(s, id)) : {}; };
  const reachIn = (objects, id) => {
    const seen = new Set(), todo = id ? [id] : [];
    while (todo.length) { const x = todo.pop(); if (seen.has(x) || !objects[x]) continue; seen.add(x); todo.push(...objects[x].parents); }
    return seen;
  };
  const reach = (s, ref) => reachIn(s.objects, ref && G.tryResolve(s, ref));
  const findIn = (objects, msg) => Object.keys(objects).find(k => objects[k].type === 'commit' && objects[k].message === msg);
  const find = (s, msg) => findIn(s.objects, msg);
  const has = (s, ref, msg) => { const id = find(s, msg); return !!id && reach(s, ref).has(id); };
  const linear = (objects, id) => [...reachIn(objects, id)].every(k => objects[k].parents.length < 2);
  const clean = s => { const st = G.status(s); return !st.staged.length && !st.unstaged.length && !st.untracked.length && !st.conflicts.length; };
  // El servidor simulado
  const srv = s => s.server[URL] || { objects: {}, heads: {}, tags: {} };
  const srvHead = (s, b = 'main') => srv(s).heads[b] || null;
  const srvReach = (s, b = 'main') => reachIn(srv(s).objects, srvHead(s, b));
  const srvFile = (s, path, b = 'main') => {
    const r = srv(s), id = r.heads[b], blob = id && r.objects[id].tree[path];
    return blob ? r.objects[blob].content : null;
  };
  /** Ramas distintas de main que cumplen algo: cuando el nombre da igual, vale cualquiera. */
  const otherBranch = (s, fn) => Object.keys(s.refs.heads).find(b => b !== 'main' && fn(b));
  const synced = (s, b = 'main') => !!s.refs.heads[b] && srvHead(s, b) === s.refs.heads[b];

  /** Repositorio del equipo ya subido al remoto; devuelve el estado de quien lo creó. */
  const team = (files, steps = []) => repo(files, ['git add .', 'git commit -m "Textos originales"', ...steps, `git remote add origin ${URL}`, 'git push -u origin main']);
  /** Un clon del repositorio del equipo que comparte el mismo «servidor». */
  function cloneOf(t) {
    const s = base({});
    Object.assign(s, { server: t.server, seq: t.seq, clock: t.clock });
    return G.script(s, [`git clone ${URL}`]);
  }
  const sync = (a, b) => { b.seq = a.seq = Math.max(a.seq, b.seq); b.clock = a.clock = Math.max(a.clock, b.clock); };
  const asAlex = t => { t.config['user.name'] = 'Alex'; t.config['user.email'] = 'alex@dojo.git'; return t; };

  const RESOLVED = T.quijote.replace('lantejas los viernes', 'lentejas los viernes');
  const SIC = T.quijote.replace('lantejas los viernes', 'lantejas (sic) los viernes');
  const FIRMA_M = T.coplas + '\n— Jorge Manrique\n';
  const PROLOGO = 'Prólogo a esta edición\n\nOfrecemos aquí, con ortografía modernizada, algunos clásicos de nuestra lengua.\n';
  const NOTAS = '\n[Notas de edición: cotejar con la príncipe de 1605; glosar «vellorí» y «velarte».]\n';
  const RIMA_OK = T.becquer.replace('Poesía... eres tú.', 'Poesía… eres tú.');
  const JORNADA = '(Monólogo de Segismundo, jornada II)';
  const FIRMA_C = '— Pedro Calderón de la Barca';

  /*
   * Cada ejercicio: level (1-5), title, story (párrafos), goals (criterios comprobables), setup,
   * hints (de la más vaga a casi la solución), solution (para los tests: comandos o funciones; «!» = debe fallar)
   * y lesson (lo que se cuenta al terminar).
   */
  const exercises = [
    {
      id: 'primer-dia', level: 1, short: false, icon: '📁',
      title: 'Primer día en la editorial',
      story: [
        'Empiezas hoy en la <b>Editorial Dojo</b>. Lucía, la editora jefa, te pasa una carpeta con dos textos que nunca han estado bajo control de versiones.',
        '«Quiero que, desde hoy, cada cambio quede registrado. Empieza por guardar los textos tal y como están ahora.»',
      ],
      goals: [
        ['La carpeta es un repositorio de git', s => s.initialized],
        ['Hay un commit con <code>quijote.txt</code> y <code>coplas.txt</code> tal y como están', s => tree(s)['quijote.txt'] === T.quijote && tree(s)['coplas.txt'] === T.coplas],
        ['No queda nada pendiente: el árbol de trabajo está limpio', s => s.initialized && !!G.headId(s) && clean(s)],
      ],
      setup: () => base({ 'quijote.txt': T.quijote, 'coplas.txt': T.coplas }),
      hints: [
        'Antes de guardar nada, la carpeta tiene que convertirse en un repositorio.',
        'Un commit guarda lo que hay en staging, así que antes hay que añadir los archivos.',
        'git init, git add . y git commit -m "Textos originales"',
      ],
      solution: ['git init', 'git add .', 'git commit -m "Textos originales"'],
      lesson: '<code>init</code> crea el repositorio, <code>add</code> elige qué entra en la foto y <code>commit</code> la toma.',
    },
    {
      id: 'solo-lo-que-toca', level: 1, short: true, icon: '✂️',
      title: 'Solo lo que toca',
      story: [
        'Has corregido «lantejas» por «lentejas» en el <i>Quijote</i>. También has empezado a revisar las <i>Coplas</i>, pero esa revisión está a medias.',
        'Lucía necesita ya la corrección del <i>Quijote</i> guardada en un commit. Lo de las <i>Coplas</i> no debe entrar todavía… y tampoco quieres perderlo.',
      ],
      goals: [
        ['El último commit incluye la corrección de <code>quijote.txt</code>', s => tree(s)['quijote.txt'] === RESOLVED],
        ['<code>coplas.txt</code> no ha cambiado en ningún commit', s => [...reach(s, 'HEAD')].every(id => G.contents(s, s.objects[id].tree)['coplas.txt'] === T.coplas)],
        ['Tu revisión de <code>coplas.txt</code> sigue en la carpeta', s => (s.files['coplas.txt'] || '').includes('[PENDIENTE')],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'coplas.txt': T.coplas }, ['git add .', 'git commit -m "Textos originales"', s => {
        s.files['quijote.txt'] = RESOLVED;
        s.files['coplas.txt'] = T.coplas + '[PENDIENTE: revisar la métrica de la segunda copla]\n';
      }]),
      hints: [
        'Un commit solo incluye lo que pasas a staging, no todo lo que hayas cambiado.',
        'Puedes pasar a staging un archivo concreto en lugar de todos. Ojo con commit -a: se lo llevaría todo.',
        'git add quijote.txt y git commit -m "Corrige lantejas"',
      ],
      solution: ['git add quijote.txt', 'git commit -m "Corrige lantejas"'],
      lesson: 'Staging existe precisamente para esto: decidir qué cambios van juntos en cada commit. <code>git add archivo</code> elige; <code>git add .</code> o <code>commit -a</code> se lo llevan todo.',
    },
    {
      id: 'mensaje', level: 1, short: false, icon: '✏️',
      title: 'Una errata en el mensaje',
      story: [
        'Acabas de hacer un commit y te das cuenta de que en el mensaje has escrito «Becker» en lugar de «Bécquer». Todavía no lo has compartido con nadie.',
        'Lucía es muy quisquillosa con los nombres: el historial no puede quedarse con esa errata.',
      ],
      goals: [
        ['El último commit nombra a «Bécquer», bien escrito', s => /Bécquer/.test(s.initialized && G.headId(s) ? s.objects[G.headId(s)].message : '')],
        ['Ningún commit de la rama tiene el nombre mal escrito', s => [...reach(s, 'HEAD')].every(id => !/Becker/.test(s.objects[id].message))],
        ['Sigue habiendo dos commits, y el último añade <code>becquer.txt</code>', s => reach(s, 'HEAD').size === 2 && 'becquer.txt' in tree(s) && !('becquer.txt' in tree(s, 'HEAD~1'))],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote }, ['git add .', 'git commit -m "Capítulo I"',
        s => { s.files['becquer.txt'] = T.becquer; }, 'git add becquer.txt', 'git commit -m "Añade la Rima XXI de Becker"']),
      hints: [
        'No hace falta un commit nuevo: puedes rehacer el último.',
        'git commit tiene una opción para enmendar (amend) el último commit.',
        'git commit --amend -m "Añade la Rima XXI de Bécquer"',
      ],
      solution: ['git commit --amend -m "Añade la Rima XXI de Bécquer"'],
      lesson: '<code>--amend</code> sustituye el último commit por otro nuevo, con otro hash. Es perfecto para lo que aún no has compartido; si ya lo subiste, tus compañeros tendrían el viejo.',
    },
    {
      id: 'formateador', level: 1, short: true, icon: '🧹',
      title: 'El formateador desastroso',
      story: [
        'Has probado un «formateador automático» y ha destrozado los tres textos: mayúsculas por todas partes, versos desordenados… Nada de eso estaba en ningún commit.',
        'Por suerte, antes habías empezado un archivo nuevo, <code>prologo.txt</code>, que aún no has añadido a git y que no quieres perder.',
      ],
      goals: [
        ['Los tres textos vuelven a estar como en el último commit', s => ['quijote.txt', 'vida-es-sueno.txt', 'coplas.txt'].every(p => s.files[p] === tree(s)[p] && s.index[p] === G.treeOf(s, G.headId(s))[p])],
        ['<code>prologo.txt</code> sigue en la carpeta, intacto', s => s.files['prologo.txt'] === PROLOGO],
        ['No has hecho commits nuevos', s => reach(s, 'HEAD').size === 1],
      ],
      setup: () => {
        const s = repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida, 'coplas.txt': T.coplas }, ['git add .', 'git commit -m "Textos revisados"']);
        s.files['quijote.txt'] = T.quijote.toUpperCase();
        s.files['vida-es-sueno.txt'] = G.splitLines(T.vida).reverse().join('\n') + '\n';
        s.files['coplas.txt'] = T.coplas.replace(/,/g, ' ,').replace(/;/g, ' ;');
        s.files['prologo.txt'] = PROLOGO;
        return s;
      },
      hints: [
        'Los cambios que no están en un commit se pueden descartar, archivo a archivo o todos a la vez.',
        'git restore devuelve los archivos a su versión guardada. Cuidado con git clean: borraría prologo.txt.',
        'git restore . (o git restore quijote.txt vida-es-sueno.txt coplas.txt)',
      ],
      solution: ['git restore .'],
      lesson: '<code>git restore</code> descarta cambios de archivos que git ya sigue, y no toca los que no conoce, como <code>prologo.txt</code>. Lo descartado no se puede recuperar: no estaba en ningún commit.',
    },
    {
      id: 'experimento', level: 2, short: false, icon: '🧪',
      title: 'Una prueba sin riesgo',
      story: [
        'A Lucía se le ha ocurrido maquetar las <i>Coplas</i> de otra manera, pero no lo tiene claro. Te pide que lo pruebes en una rama aparte (llámala, por ejemplo, <code>maquetacion</code>), con al menos un commit que cambie <code>coplas.txt</code>.',
        '<code>main</code> no se puede tocar: el resto del equipo trabaja sobre ella.',
      ],
      goals: [
        ['Hay una rama aparte, que no es <code>main</code>, con al menos un commit propio que cambia <code>coplas.txt</code>', s => !!otherBranch(s, b => s.refs.heads[b] !== s.refs.heads.main && reach(s, b).has(s.refs.heads.main) && tree(s, b)['coplas.txt'] !== T.coplas)],
        ['<code>main</code> sigue exactamente donde estaba', s => s.refs.heads.main === find(s, 'Corrige lantejas')],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'coplas.txt': T.coplas }, ['git add .', 'git commit -m "Textos originales"',
        s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"']),
      hints: [
        'Primero la rama, después los cambios: si haces el commit en main, ya la has tocado.',
        'git switch -c crea una rama y te cambia a ella. Luego edita coplas.txt y haz commit.',
        'git switch -c maquetacion, edit coplas.txt, git commit -am "Prueba de maquetación"',
      ],
      solution: ['git switch -c maquetacion', s => { s.files['coplas.txt'] = T.coplas.replace('\n\n', '\n\n* * *\n\n'); }, 'git commit -am "Prueba de maquetación"'],
      lesson: 'Una rama cuesta nada y aísla el experimento. Si a Lucía no le gusta, basta con borrarla; si le gusta, se fusiona.',
    },
    {
      id: 'integra', level: 2, short: true, icon: '🔀',
      title: 'Una rama que sobra',
      story: [
        'Una compañera ha dejado lista la rama <code>correcciones</code> con dos commits revisados. Mientras tanto, en <code>main</code> se añadieron las <i>Coplas</i>.',
        'Lucía quiere esas correcciones en <code>main</code>, y que la rama no se quede colgando: «una rama terminada es una rama que sobra».',
      ],
      goals: [
        ['<code>main</code> contiene los dos commits de <code>correcciones</code>', s => has(s, 'main', 'Corrige lantejas') && has(s, 'main', 'Firma de Calderón')],
        ['<code>main</code> conserva las <i>Coplas</i>', s => tree(s, 'main')['coplas.txt'] === T.coplas],
        ['La rama <code>correcciones</code> ya no existe', s => !s.refs.heads.correcciones],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, ['git add .', 'git commit -m "Textos originales"',
        'git switch -c correcciones', s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"',
        s => { s.files['vida-es-sueno.txt'] += '\n' + FIRMA_C + '\n'; }, 'git commit -am "Firma de Calderón"',
        'git switch main', s => { s.files['coplas.txt'] = T.coplas; }, 'git add coplas.txt', 'git commit -m "Añade las Coplas"']),
      hints: [
        'Para traer una rama a otra, colócate en la de destino.',
        'git merge trae los commits; git branch -d borra una rama que ya está fusionada (y se niega si no lo está).',
        'git merge correcciones y después git branch -d correcciones',
      ],
      solution: ['git merge correcciones', 'git branch -d correcciones'],
      lesson: 'Borrar una rama fusionada no borra nada de trabajo: sus commits siguen en <code>main</code>. Por eso <code>-d</code> es seguro, y <code>-D</code> (que borra aunque no esté fusionada) no lo es.',
    },
    {
      id: 'urgente', level: 2, short: true, icon: '📞',
      title: 'Interrupción urgente',
      story: [
        'Llevas un rato añadiendo notas de edición al final de <code>quijote.txt</code>; están a medias.',
        'Suena el teléfono: Lucía necesita <b>ya</b> un commit que corrija «lantejas» por «lentejas» en ese mismo archivo, pero sin tus notas, que no están listas. Después quieres seguir con ellas donde las dejaste.',
      ],
      goals: [
        ['El último commit corrige «lentejas»', s => /lentejas los viernes/.test(tree(s)['quijote.txt'] || '')],
        ['Tus notas no han entrado en ningún commit', s => [...reach(s, 'HEAD')].every(id => !/Notas de edición/.test(G.contents(s, s.objects[id].tree)['quijote.txt'] || ''))],
        ['Tus notas siguen en <code>quijote.txt</code>, junto a la corrección', s => s.files['quijote.txt'] === RESOLVED + NOTAS],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, ['git add .', 'git commit -m "Textos originales"',
        s => { s.files['quijote.txt'] = T.quijote + NOTAS; }]),
      hints: [
        'Necesitas apartar un momento tu trabajo a medias, dejar el archivo limpio y recuperarlo después.',
        'git stash guarda los cambios sin confirmar y deja el árbol limpio; git stash pop los devuelve.',
        'git stash, edit quijote.txt (lentejas), git commit -am "Corrige lantejas" y git stash pop',
      ],
      solution: ['git stash', s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"', 'git stash pop'],
      lesson: 'El stash es un cajón para el trabajo a medias. Al hacer <code>pop</code>, git aplica tus cambios encima del commit nuevo: como tocaban líneas distintas, encajan solos.',
    },
    {
      id: 'version', level: 2, short: false, icon: '🏷️',
      title: 'La primera edición',
      story: [
        'La edición revisada ya está en la imprenta: es el commit «Edición revisada». Después seguiste con el capítulo II, que no forma parte de esa edición.',
        'Lucía quiere esa versión marcada para siempre como <code>v1.0</code>, con una nota que explique qué es. Una etiqueta «ligera», sin mensaje, no le vale.',
      ],
      goals: [
        ['Existe la etiqueta <code>v1.0</code>', s => !!s.refs.tags['v1.0']],
        ['<code>v1.0</code> señala el commit «Edición revisada», no el último', s => !!s.refs.tags['v1.0'] && s.refs.tags['v1.0'].target === find(s, 'Edición revisada')],
        ['<code>v1.0</code> es una etiqueta anotada, con mensaje', s => !!(s.refs.tags['v1.0'] && s.refs.tags['v1.0'].message)],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, ['git add .', 'git commit -m "Textos originales"',
        s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Edición revisada"',
        s => { s.files['capitulo2.txt'] = T.quijote2; }, 'git add capitulo2.txt', 'git commit -m "Borrador del capítulo II"']),
      hints: [
        'Una etiqueta puede señalar cualquier commit, no solo el último.',
        'git tag -a crea una etiqueta anotada y -m le pone el mensaje. Al final puedes indicar el commit: su hash o HEAD~1.',
        'git tag -a v1.0 -m "Primera edición" HEAD~1',
      ],
      solution: ['git tag -a v1.0 -m "Primera edición" HEAD~1'],
      lesson: 'A diferencia de una rama, una etiqueta no se mueve nunca. Las anotadas guardan además quién la puso y por qué: son las que se usan para publicar versiones.',
    },
    {
      id: 'conflicto', level: 3, short: true, icon: '⚔️',
      title: 'Dos editores, una línea',
      story: [
        'Dos personas han revisado la misma línea del <i>Quijote</i>: en <code>main</code> alguien escribió «lantejas (sic)», y en la rama <code>revision</code> otra persona lo cambió por «lentejas».',
        'Lucía ha decidido: el texto final dirá «lentejas los viernes,», sin «(sic)». Integra <code>revision</code> en <code>main</code> con esa decisión.',
      ],
      goals: [
        ['<code>main</code> incluye la rama <code>revision</code>', s => !!s.refs.heads.revision && reach(s, 'main').has(s.refs.heads.revision)],
        ['La línea dice «lentejas los viernes,», sin «(sic)» ni marcadores', s => tree(s, 'main')['quijote.txt'] === RESOLVED],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote }, ['git add .', 'git commit -m "Capítulo I"',
        'git switch -c revision', s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Moderniza: lentejas"',
        'git switch main', s => { s.files['quijote.txt'] = SIC; }, 'git commit -am "Marca la errata con (sic)"']),
      hints: [
        'Al fusionar, git no sabrá con qué versión quedarse y te lo preguntará dentro del propio archivo.',
        'Tras git merge, edita quijote.txt: deja la línea buena y borra <<<<<<<, ======= y >>>>>>>. Luego git add y git commit.',
        'git merge revision, edit quijote.txt, git add quijote.txt y git commit',
      ],
      solution: ['git merge revision', s => { s.files['quijote.txt'] = RESOLVED; }, 'git add quijote.txt', 'git commit'],
      lesson: 'Un conflicto es git preguntándote. Tú decides el texto final (una versión, la otra o una mezcla), lo marcas como resuelto con <code>add</code> y cierras la fusión con <code>commit</code>.',
    },
    {
      id: 'revertir', level: 3, short: true, icon: '⏪',
      title: 'El commit que se comió una copla',
      story: [
        'Hace días alguien subió al repositorio del equipo un commit, «Reformatea las Coplas», que en realidad borró la segunda copla entera. Encima hay otros dos commits buenos, y todo el equipo tiene ya esa historia.',
        'Hay que recuperar la copla <b>sin reescribir la historia compartida</b>, y el arreglo tiene que llegar al remoto.',
      ],
      goals: [
        ['<code>coplas.txt</code> vuelve a tener las dos coplas', s => tree(s, 'main')['coplas.txt'] === T.coplas],
        ['Los dos commits posteriores siguen ahí', s => tree(s, 'main')['quijote.txt'] === RESOLVED && 'vida-es-sueno.txt' in tree(s, 'main')],
        ['La historia compartida no se ha reescrito', s => has(s, 'main', 'Añade La vida es sueño') && has(s, 'main', 'Reformatea las Coplas')],
        ['El remoto tiene el arreglo', s => synced(s) && srvFile(s, 'coplas.txt') === T.coplas],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'coplas.txt': T.coplas }, ['git add .', 'git commit -m "Textos originales"',
        s => { s.files['coplas.txt'] = G.splitLines(T.coplas).slice(0, 12).join('\n') + '\n'; }, 'git commit -am "Reformatea las Coplas"',
        s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"',
        s => { s.files['vida-es-sueno.txt'] = T.vida; }, 'git add vida-es-sueno.txt', 'git commit -m "Añade La vida es sueño"',
        `git remote add origin ${URL}`, 'git push -u origin main']),
      hints: [
        'Si la historia ya es de todos, no la borres: añade un commit nuevo que deshaga el malo.',
        'git revert crea un commit que hace exactamente lo contrario de otro. Busca el hash con git log --oneline.',
        'git revert HEAD~2 y después git push',
      ],
      solution: ['git revert HEAD~2', 'git push'],
      lesson: '<code>revert</code> no borra nada: añade un commit que deshace otro. Es la forma segura de corregir lo que ya está compartido. <code>reset</code> solo es buena idea con commits que nadie más tiene.',
    },
    {
      id: 'rama-borrada', level: 3, short: false, icon: '🕵️',
      title: 'La rama borrada',
      story: [
        'Ayer, haciendo limpieza, borraste la rama <code>capitulo-2</code> con <code>git branch -D</code>… y era la única copia del capítulo II, que nunca llegó a fusionarse.',
        'Lucía lo necesita para mañana. Recupera la rama, con el mismo nombre y todo su trabajo.',
      ],
      goals: [
        ['Existe otra vez la rama <code>capitulo-2</code>', s => !!s.refs.heads['capitulo-2']],
        ['<code>capitulo-2</code> llega hasta su último commit, «Sigue el capítulo II»', s => has(s, 'capitulo-2', 'Sigue el capítulo II')],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote }, ['git add .', 'git commit -m "Capítulo I"',
        'git switch -c capitulo-2', s => { s.files['capitulo2.txt'] = G.splitLines(T.quijote2)[0] + '\n'; }, 'git add capitulo2.txt', 'git commit -m "Empieza el capítulo II"',
        s => { s.files['capitulo2.txt'] = T.quijote2; }, 'git commit -am "Sigue el capítulo II"',
        'git switch main', 'git branch -D capitulo-2']),
      hints: [
        'Al borrar la rama no se borraron sus commits: solo se perdió la etiqueta que apuntaba a ellos.',
        'git reflog muestra por dónde ha pasado HEAD, con los hashes. git branch <nombre> <hash> crea una rama en cualquier commit.',
        'git reflog y luego git branch capitulo-2 <hash de «Sigue el capítulo II»> (o HEAD@{1})',
      ],
      solution: ['git reflog', 'git branch capitulo-2 HEAD@{1}'],
      lesson: 'Una rama es solo una etiqueta. Mientras recuerdes el hash (y el reflog lo recuerda por ti), puedes volver a colgarla del commit que quieras.',
    },
    {
      id: 'cereza-remota', level: 3, short: false, icon: '🍒',
      title: 'Solo el arreglo de Alex',
      story: [
        'Alex ha subido al remoto una rama <code>experimental</code> con pruebas para la próxima edición. Entre ellas hay un commit que corrige la puntuación de la <i>Rima</i> de Bécquer.',
        'Lucía quiere esa corrección en tu <code>main</code> ya; el resto de la rama no está listo y no debe llegar. Tu repositorio aún no sabe nada de esa rama.',
      ],
      goals: [
        ['<code>main</code> tiene la corrección de la <i>Rima</i>', s => tree(s, 'main')['becquer.txt'] === RIMA_OK],
        ['Nada más de <code>experimental</code> ha llegado a <code>main</code>', s => {
          const tip = srvHead(s, 'experimental'), r = reach(s, 'main');
          return !!tip && !('ilustraciones.txt' in tree(s, 'main')) && !r.has(tip) && !r.has(srv(s).objects[tip].parents[0]);
        }],
      ],
      setup: () => {
        const t = team({ 'quijote.txt': T.quijote, 'becquer.txt': T.becquer });
        const s = cloneOf(t);
        sync(s, asAlex(t));
        G.script(t, ['git switch -c experimental', u => { u.files['becquer.txt'] = RIMA_OK; }, 'git commit -am "Corrige la puntuación de la Rima"',
          u => { u.files['ilustraciones.txt'] = '[Boceto de portada: un rocín flaco junto a un galgo corredor]\n'; }, 'git add ilustraciones.txt', 'git commit -m "Prueba: ilustraciones (no publicar)"',
          'git push -u origin experimental']);
        sync(t, s);
        return s;
      },
      hints: [
        'Antes de copiar un commit del remoto, tu repositorio tiene que conocerlo.',
        'git fetch descarga las ramas del remoto (aparecerá origin/experimental). Después, git cherry-pick copia un único commit.',
        'git fetch, git log --oneline origin/experimental y git cherry-pick origin/experimental~1',
      ],
      solution: ['git fetch', 'git cherry-pick origin/experimental~1'],
      lesson: '<code>fetch</code> trae sin tocar tus ramas; <code>cherry-pick</code> copia solo lo que eliges. Un <code>merge</code> o un <code>pull</code> de esa rama te habría traído también las ilustraciones.',
    },
    {
      id: 'push-rechazado', level: 4, short: true, icon: '🚫',
      title: 'Alguien subió antes que tú',
      story: [
        'Has corregido una errata y quieres subirla al repositorio del equipo. Lo que no sabes es que, hace un rato, Alex subió su propio cambio.',
        'Tu trabajo tiene que acabar en el remoto sin que se pierda el de Alex.',
      ],
      goals: [
        ['Tu corrección está en el remoto', s => { const id = find(s, 'Corrige lantejas'); return !!id && srvReach(s).has(id); }],
        ['El commit de Alex sigue en el remoto', s => [...srvReach(s)].some(id => srv(s).objects[id].author === 'Alex')],
        ['Tu <code>main</code> y la del remoto coinciden', s => synced(s)],
      ],
      setup: () => {
        const s = cloneOf(team({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }));
        return G.script(s, [u => { u.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"', 'colega']);
      },
      hints: [
        'Si git rechaza tu push no es culpa tuya: el remoto tiene algo que tú no tienes. Nunca lo fuerces.',
        'Trae primero lo del remoto e intégralo (git pull); después vuelve a subir.',
        'git push (rechazado), git pull y git push',
      ],
      solution: ['!git push', 'git pull', 'git push'],
      lesson: 'El rechazo protege el trabajo de Alex. <code>pull</code> trae su commit y lo fusiona con el tuyo; a partir de ahí tu <code>main</code> contiene las dos cosas y el push ya es un simple avance.',
    },
    {
      id: 'historia-lineal', level: 4, short: false, icon: '📏',
      title: 'Una norma del equipo',
      story: [
        'El equipo tiene una norma: la rama <code>main</code> del remoto debe ser una línea recta, sin commits de fusión.',
        'Tu rama <code>glosario</code> salió de <code>main</code> hace tiempo, y <code>main</code> ha avanzado desde entonces. Lucía quiere el glosario publicado en <code>main</code> del remoto, respetando la norma.',
      ],
      goals: [
        ['<code>main</code> del remoto incluye el glosario', s => /vellorí/.test(srvFile(s, 'glosario.txt') || '')],
        ['…y la corrección que ya estaba («Corrige lantejas»)', s => { const id = find(s, 'Corrige lantejas'); return !!id && srvReach(s).has(id); }],
        ['Ningún commit de <code>main</code> es una fusión', s => !!srvHead(s) && linear(srv(s).objects, srvHead(s))],
        ['Tu <code>main</code> y la del remoto coinciden', s => synced(s)],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'coplas.txt': T.coplas }, ['git add .', 'git commit -m "Textos originales"',
        `git remote add origin ${URL}`, 'git push -u origin main',
        'git switch -c glosario', s => { s.files['glosario.txt'] = 'adarga: escudo de cuero\n'; }, 'git add glosario.txt', 'git commit -m "Empieza el glosario"',
        s => { s.files['glosario.txt'] += 'vellorí: paño de color pardo\n'; }, 'git commit -am "Amplía el glosario"',
        'git switch main', s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"', 'git push']),
      hints: [
        'Un merge normal crearía un commit de fusión. Hay otra forma de colocar tus commits encima de main.',
        'Desde glosario, git rebase main recoloca sus commits; después, fusionar en main será un fast-forward.',
        'git switch glosario, git rebase main, git switch main, git merge glosario y git push',
      ],
      solution: ['git switch glosario', 'git rebase main', 'git switch main', 'git merge glosario', 'git push'],
      lesson: 'Con <code>rebase</code> tu rama parece nacida hoy, y el merge posterior solo mueve la etiqueta. Se puede hacer porque <code>glosario</code> no estaba compartida: sus commits cambian de hash.',
    },
    {
      id: 'rama-equivocada', level: 4, short: true, icon: '🔁',
      title: 'Commits en la rama equivocada',
      story: [
        'Has hecho dos commits con un prólogo nuevo… directamente en <code>main</code>. La norma es que todo lo nuevo vaya en su propia rama hasta que Lucía lo revise.',
        'Por suerte aún no has hecho push. Deja esos dos commits en una rama propia (por ejemplo, <code>nuevo-prologo</code>) y <code>main</code> como está en el remoto.',
      ],
      goals: [
        ['Otra rama distinta de <code>main</code> tiene el prólogo completo', s => !!otherBranch(s, b => tree(s, b)['prologo.txt'] === PROLOGO && has(s, b, 'Corrige lantejas'))],
        ['<code>main</code> no contiene el prólogo', s => !!s.refs.heads.main && !('prologo.txt' in tree(s, 'main'))],
        ['<code>main</code> está otra vez donde la del remoto', s => synced(s)],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote }, ['git add .', 'git commit -m "Textos originales"',
        s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"',
        `git remote add origin ${URL}`, 'git push -u origin main',
        s => { s.files['prologo.txt'] = PROLOGO.split('\n')[0] + '\n'; }, 'git add prologo.txt', 'git commit -m "Empieza el prólogo"',
        s => { s.files['prologo.txt'] = PROLOGO; }, 'git commit -am "Termina el prólogo"']),
      hints: [
        'Una rama es una etiqueta: puedes crear una donde estás ahora y luego llevar main hacia atrás.',
        'git branch crea la rama sin cambiarte a ella; git reset --hard mueve la rama actual a otro commit, por ejemplo a origin/main.',
        'git branch nuevo-prologo y git reset --hard origin/main',
      ],
      solution: ['git branch nuevo-prologo', 'git reset --hard origin/main'],
      lesson: 'Nada se ha copiado ni rehecho: los mismos dos commits tienen ahora otra etiqueta, y <code>main</code> ha retrocedido. <code>reset --hard</code> es seguro aquí porque antes pusiste a salvo el trabajo con una rama.',
    },
    {
      id: 'rebase-conflicto', level: 4, short: false, icon: '🧩',
      title: 'Al día, sin fusiones',
      story: [
        'Tu rama <code>ortografia</code> moderniza «lantejas» → «lentejas». Mientras tanto, en <code>main</code> alguien marcó esa palabra con «(sic)» y añadió la firma de Manrique a las <i>Coplas</i>.',
        'Antes de proponer tu rama, Lucía te pide que la pongas al día <b>encima</b> de <code>main</code>, sin commits de fusión, y que prevalezca tu versión: «lentejas los viernes,».',
      ],
      goals: [
        ['<code>ortografia</code> parte del último commit de <code>main</code>', s => !!s.refs.heads.ortografia && reach(s, 'ortografia').has(s.refs.heads.main)],
        ['Sin commits de fusión en <code>ortografia</code>', s => !!s.refs.heads.ortografia && linear(s.objects, s.refs.heads.ortografia)],
        ['En <code>ortografia</code>, la línea dice «lentejas los viernes,»', s => tree(s, 'ortografia')['quijote.txt'] === RESOLVED],
        ['<code>ortografia</code> conserva la firma de Manrique', s => tree(s, 'ortografia')['coplas.txt'] === FIRMA_M],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'coplas.txt': T.coplas }, ['git add .', 'git commit -m "Textos originales"',
        'git switch -c ortografia', s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Moderniza: lentejas"',
        'git switch main', s => { s.files['quijote.txt'] = SIC; }, 'git commit -am "Marca la errata con (sic)"',
        s => { s.files['coplas.txt'] = FIRMA_M; }, 'git commit -am "Firma de Manrique"']),
      hints: [
        'Poner una rama al día sin fusiones es un rebase. Habrá conflicto: se resuelve como en un merge.',
        'Desde ortografia, git rebase main. Cuando pare, edita el archivo, git add, y sigue con git rebase --continue (no con commit).',
        'git switch ortografia, git rebase main, edit quijote.txt, git add quijote.txt y git rebase --continue',
      ],
      solution: ['git switch ortografia', 'git rebase main', s => { s.files['quijote.txt'] = RESOLVED; }, 'git add quijote.txt', 'git rebase --continue'],
      lesson: 'Durante un rebase, git va aplicando tus commits uno a uno; si uno choca, se para y te deja resolverlo. <code>--continue</code> sigue con el resto y <code>--abort</code> lo deja todo como estaba.',
    },
    {
      id: 'secreto', level: 5, short: true, icon: '🔐',
      title: 'Una contraseña en el historial',
      story: [
        'Repasando el historial ves que en el commit «Firma de Manrique» se coló <code>claves.txt</code>, con la contraseña de la imprenta. Después de ese commit hiciste otro.',
        'No se ha subido nada todavía. Lucía quiere que la contraseña no aparezca en ningún commit de <code>main</code>, sin perder lo demás.',
      ],
      goals: [
        ['Ningún commit de <code>main</code> contiene <code>claves.txt</code>', s => !!s.refs.heads.main && [...reach(s, 'main')].every(id => !('claves.txt' in s.objects[id].tree))],
        ['<code>main</code> conserva la firma de Manrique', s => tree(s, 'main')['coplas.txt'] === FIRMA_M],
        ['<code>main</code> conserva la <i>Rima XXI</i>', s => tree(s, 'main')['becquer.txt'] === T.becquer],
        ['<code>claves.txt</code> no está preparado para el próximo commit', s => !('claves.txt' in s.index)],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'coplas.txt': T.coplas }, ['git add .', 'git commit -m "Textos originales"',
        s => { s.files['coplas.txt'] = FIRMA_M; s.files['claves.txt'] = 'imprenta: editorial\ncontraseña: rocin-flaco-1605\n'; }, 'git add .', 'git commit -m "Firma de Manrique"',
        s => { s.files['becquer.txt'] = T.becquer; }, 'git add becquer.txt', 'git commit -m "Añade la Rima XXI"']),
      hints: [
        'Hay que rehacer los dos últimos commits. Sin rebase interactivo, puedes deshacerlos conservando sus cambios.',
        'git reset --soft HEAD~2 deshace los dos commits y deja todo en staging. Saca claves.txt de ahí y vuelve a hacer commit.',
        'git reset --soft HEAD~2, git restore --staged claves.txt y git commit -m "Firma de Manrique y Rima XXI"',
      ],
      solution: ['git reset --soft HEAD~2', 'git restore --staged claves.txt', 'git commit -m "Firma de Manrique y Rima XXI"'],
      lesson: 'Reescribir el historial solo es sencillo antes de compartirlo. Ojo: los commits viejos siguen un tiempo en el reflog, y si la contraseña hubiera llegado al remoto habría que darla por perdida y cambiarla.',
    },
    {
      id: 'conflicto-remoto', level: 5, short: false, icon: '🌩️',
      title: 'Choque en el remoto',
      story: [
        'Has añadido al final de <code>vida-es-sueno.txt</code> de dónde sale el monólogo. Al mismo tiempo, Alex añadió la firma de Calderón en ese mismo sitio, y ya lo ha subido.',
        'Lucía quiere las dos cosas en el texto final, y todo publicado en el remoto.',
      ],
      goals: [
        ['El remoto tiene tu commit y el de Alex', s => { const mine = find(s, 'Indica la jornada del monólogo'), r = srvReach(s); return !!mine && r.has(mine) && r.has(findIn(srv(s).objects, 'Firma de Calderón')); }],
        ['<code>vida-es-sueno.txt</code> tiene la firma y la jornada, sin marcadores', s => { const v = srvFile(s, 'vida-es-sueno.txt') || ''; return v.includes(FIRMA_C) && v.includes(JORNADA) && !G.MARKER.test(v); }],
        ['Tu <code>main</code> y la del remoto coinciden', s => synced(s)],
      ],
      setup: () => {
        const t = team({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida });
        const s = cloneOf(t);
        sync(s, asAlex(t));
        G.script(t, [u => { u.files['vida-es-sueno.txt'] += '\n' + FIRMA_C + '\n'; }, 'git commit -am "Firma de Calderón"', 'git push']);
        sync(t, s);
        return G.script(s, [u => { u.files['vida-es-sueno.txt'] += '\n' + JORNADA + '\n'; }, 'git commit -am "Indica la jornada del monólogo"']);
      },
      hints: [
        'Primero hay que traer lo de Alex; como habéis tocado las mismas líneas, git te pedirá que decidas.',
        'git pull parará con un conflicto: edita vida-es-sueno.txt dejando las dos líneas, luego git add y git commit, y por último git push.',
        'git pull, edit vida-es-sueno.txt (deja la firma y la jornada, quita los marcadores), git add vida-es-sueno.txt, git commit y git push',
      ],
      solution: ['!git push', 'git pull', s => { s.files['vida-es-sueno.txt'] = T.vida + '\n' + FIRMA_C + '\n' + JORNADA + '\n'; }, 'git add vida-es-sueno.txt', 'git commit', 'git push'],
      lesson: 'Es el mismo conflicto de siempre, solo que llega con <code>pull</code>. Resolverlo en tu repositorio y subir el commit de fusión deja a todo el equipo con el mismo texto.',
    },
    {
      id: 'hotfix', level: 5, short: true, icon: '🚑',
      title: 'Arreglar una versión publicada',
      story: [
        'La <code>v1.0</code> está publicada (etiqueta <code>v1.0</code>). Desde entonces, <code>main</code> tiene un borrador del capítulo II que no está listo.',
        'Un lector avisa de la errata «lantejas». Lucía quiere una <code>v1.0.1</code>: la v1.0 con la errata corregida y sin el borrador. La corrección debe llegar también a <code>main</code>, y todo debe estar en el remoto.',
      ],
      goals: [
        ['Existe <code>v1.0.1</code> y dice «lentejas»', s => !!s.refs.tags['v1.0.1'] && tree(s, s.refs.tags['v1.0.1'].target)['quijote.txt'] === RESOLVED],
        ['<code>v1.0.1</code> parte de <code>v1.0</code> y no lleva el borrador', s => {
          const t = s.refs.tags['v1.0.1'], v = s.refs.tags['v1.0'];
          return !!t && !!v && reach(s, t.target).has(v.target) && !('capitulo2.txt' in tree(s, t.target));
        }],
        ['<code>main</code> tiene la corrección y conserva el borrador', s => tree(s, 'main')['quijote.txt'] === RESOLVED && 'capitulo2.txt' in tree(s, 'main')],
        ['El remoto tiene <code>v1.0.1</code> y <code>main</code> al día', s => !!srv(s).tags['v1.0.1'] && !!s.refs.tags['v1.0.1'] && srv(s).tags['v1.0.1'].target === s.refs.tags['v1.0.1'].target && synced(s)],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote }, ['git add .', 'git commit -m "Capítulo I"', 'git tag -a v1.0 -m "Primera edición"',
        `git remote add origin ${URL}`, 'git push -u origin main', 'git push --tags',
        s => { s.files['capitulo2.txt'] = T.quijote2; }, 'git add capitulo2.txt', 'git commit -m "Borrador del capítulo II"', 'git push']),
      hints: [
        'Para arreglar una versión publicada, trabaja a partir de su etiqueta, no de main.',
        'git switch -c hotfix v1.0 crea una rama en esa versión. Corrige, haz commit y etiqueta. Luego lleva el arreglo a main (merge o cherry-pick) y sube rama y etiquetas.',
        'git switch -c hotfix v1.0, edit quijote.txt, git commit -am "Corrige lantejas", git tag -a v1.0.1 -m "Errata", git switch main, git merge hotfix, git push y git push --tags',
      ],
      solution: ['git switch -c hotfix v1.0', s => { s.files['quijote.txt'] = RESOLVED; }, 'git commit -am "Corrige lantejas"', 'git tag -a v1.0.1 -m "Corrige una errata"',
        'git switch main', 'git merge hotfix', 'git push', 'git push --tags'],
      lesson: 'Es el flujo clásico de un <i>hotfix</i>: una rama desde la versión publicada, una etiqueta nueva y el mismo arreglo llevado a la rama principal. Las etiquetas no viajan con un push normal: hay que subirlas aparte.',
    },
    {
      id: 'rescate', level: 5, short: false, icon: '🛟',
      title: 'Rescate final',
      story: [
        'Un desastre en cadena: ayer alguien hizo <code>git reset --hard</code> en <code>main</code> y se llevó por delante el commit que añadía las <i>Coplas</i>. Sin darse cuenta, siguió trabajando: hay dos commits nuevos encima.',
        'Lucía quiere las <i>Coplas</i> de vuelta en <code>main</code> sin perder esos dos commits, y todo subido al remoto.',
      ],
      goals: [
        ['<code>main</code> vuelve a tener <code>coplas.txt</code>', s => tree(s, 'main')['coplas.txt'] === T.coplas],
        ['Los dos commits nuevos siguen en <code>main</code>', s => has(s, 'main', 'Añade la Rima XXI') && has(s, 'main', 'Firma de Calderón')],
        ['El remoto está al día', s => synced(s) && srvFile(s, 'coplas.txt') === T.coplas],
      ],
      setup: () => repo({ 'quijote.txt': T.quijote, 'vida-es-sueno.txt': T.vida }, ['git add .', 'git commit -m "Textos originales"',
        `git remote add origin ${URL}`, 'git push -u origin main',
        s => { s.files['coplas.txt'] = T.coplas; }, 'git add coplas.txt', 'git commit -m "Añade las Coplas de Manrique"',
        'git reset --hard HEAD~1',
        s => { s.files['becquer.txt'] = T.becquer; }, 'git add becquer.txt', 'git commit -m "Añade la Rima XXI"',
        s => { s.files['vida-es-sueno.txt'] += '\n' + FIRMA_C + '\n'; }, 'git commit -am "Firma de Calderón"']),
      hints: [
        'El commit perdido sigue existiendo, y hay un registro que lo recuerda.',
        'Busca su hash con git reflog y cópialo encima de main con git cherry-pick (o fusiónalo con git merge).',
        'git reflog, git cherry-pick <hash de «Añade las Coplas de Manrique»> (es HEAD@{3}) y git push',
      ],
      solution: ['git reflog', 'git cherry-pick HEAD@{3}', 'git push'],
      lesson: 'Combinar herramientas es la clave: el reflog encuentra lo perdido, cherry-pick lo trae sin mover lo demás y push lo comparte. Si has llegado hasta aquí, git ya no te va a asustar.',
    },
  ];

  /** Criterios de un ejercicio: [{ text, ok }]. Nunca deja nada a medias como «resuelto». */
  function check(ex, s) {
    return ex.goals.map(([text, fn]) => {
      let ok = false;
      try { ok = !!fn(s); } catch { ok = false; }
      return { text, ok };
    });
  }
  const solved = (ex, s) => !s.merge && check(ex, s).every(c => c.ok);

  /* ── Puntuación: 5 puntos por ejercicio, −1 por pista (mínimo 2 si lo resuelves), 0 si lo saltas ── */
  const MAX = 5;
  const points = r => (!r || r.status !== 'solved' ? 0 : Math.max(2, MAX - r.hints));
  function grade(ids, results) {
    const total = ids.reduce((a, id) => a + points(results[id]), 0);
    return { total, max: ids.length * MAX, mark: Math.round((total / (ids.length * MAX)) * 100) / 10 };
  }
  const pick = size => exercises.filter(e => size >= exercises.length || e.short).map(e => e.id);

  return { exercises, check, solved, points, grade, pick, MAX, URL };
});
