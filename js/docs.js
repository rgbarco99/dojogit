/* Dojo.git — ayuda de cada comando: la usan «git help», «git <cmd> -h» y la chuleta. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GitDocs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const groups = [
    { name: 'Empezar', cmds: ['init', 'config', 'status', 'add', 'commit'] },
    { name: 'Explorar el historial', cmds: ['log', 'diff', 'show', 'blame', 'reflog'] },
    { name: 'Deshacer', cmds: ['restore', 'reset', 'revert', 'rm', 'mv', 'clean'] },
    { name: 'Ramas', cmds: ['branch', 'switch', 'checkout', 'merge', 'tag', 'stash'] },
    { name: 'Reescribir la historia', cmds: ['cherry-pick', 'rebase'] },
    { name: 'Remotos', cmds: ['clone', 'remote', 'fetch', 'pull', 'push'] },
  ];

  const git = {
    init: {
      what: 'Crea un repositorio vacío: una carpeta oculta .git donde git guardará todo el historial.',
      usage: ['git init', 'git init -b <rama>'],
    },
    config: {
      what: 'Lee o cambia la configuración, por ejemplo el nombre y el correo que aparecerán en tus commits.',
      usage: ['git config user.name "Tu Nombre"', 'git config user.email tu@correo.es', 'git config --list'],
    },
    status: {
      what: 'Te dice en qué rama estás y qué archivos han cambiado en cada una de las tres áreas. Úsalo a todas horas.',
      usage: ['git status', 'git status -s   (formato corto)'],
    },
    add: {
      what: 'Copia el contenido actual de uno o más archivos al área de staging, para incluirlos en el próximo commit.',
      usage: ['git add <archivo>...', 'git add .        (todo)', 'git add *.txt', 'git add -u       (solo los que ya se siguen)'],
    },
    commit: {
      what: 'Guarda una foto de todo lo que hay en staging, con un mensaje, tu nombre y la fecha. Cada commit apunta a su padre.',
      usage: ['git commit -m "mensaje"', 'git commit -am "mensaje"   (añade los modificados y confirma)', 'git commit --amend -m "nuevo mensaje"', 'git commit --allow-empty -m "vacío"'],
    },
    log: {
      what: 'Recorre el historial hacia atrás, de padre en padre, desde HEAD (o desde la revisión que le digas).',
      usage: ['git log', 'git log --oneline', 'git log --oneline --graph --all', 'git log -n 3', 'git log <rama>'],
    },
    diff: {
      what: 'Muestra las diferencias línea a línea. Sin opciones: directorio de trabajo frente a staging.',
      usage: ['git diff                   (trabajo ↔ staging)', 'git diff --staged          (staging ↔ último commit)', 'git diff HEAD              (trabajo ↔ último commit)', 'git diff <a> <b>           (entre dos commits)', 'git diff main..rama', 'git diff -- <archivo>'],
    },
    show: {
      what: 'Enseña un commit: autor, fecha, mensaje y los cambios que introdujo. También el contenido de un archivo en un commit.',
      usage: ['git show', 'git show <commit>', 'git show HEAD~1:quijote.txt'],
    },
    blame: {
      what: 'Dice qué commit escribió por última vez cada línea de un archivo.',
      usage: ['git blame <archivo>'],
    },
    reflog: {
      what: 'El diario de HEAD: cada vez que HEAD se mueve (commit, checkout, reset, merge...) queda apuntado. Sirve para recuperar commits «perdidos».',
      usage: ['git reflog', 'git reset --hard HEAD@{1}'],
    },
    restore: {
      what: 'Recupera archivos: descarta cambios del directorio de trabajo o saca archivos de staging.',
      usage: ['git restore <archivo>                 (descarta cambios sin añadir)', 'git restore --staged <archivo>        (lo saca de staging)', 'git restore --source=HEAD~1 <archivo>'],
    },
    reset: {
      what: 'Mueve la rama actual a otro commit. --soft deja los cambios en staging, --mixed (por defecto) en el directorio de trabajo y --hard los borra.',
      usage: ['git reset --soft HEAD~1', 'git reset HEAD~1', 'git reset --hard <commit>', 'git reset <archivo>   (lo saca de staging)'],
    },
    revert: {
      what: 'Crea un commit nuevo que deshace los cambios de otro. No reescribe el historial: es la forma segura de deshacer algo ya compartido.',
      usage: ['git revert <commit>', 'git revert HEAD'],
    },
    rm: {
      what: 'Borra un archivo del directorio de trabajo y de staging. Con --cached lo deja en disco pero git deja de seguirlo.',
      usage: ['git rm <archivo>', 'git rm --cached <archivo>'],
    },
    mv: {
      what: 'Renombra o mueve un archivo que git ya sigue y deja el cambio en staging.',
      usage: ['git mv <origen> <destino>'],
    },
    clean: {
      what: 'Borra los archivos sin seguimiento. Pide -f para evitar sustos; con -n solo dice qué borraría.',
      usage: ['git clean -n', 'git clean -f'],
    },
    branch: {
      what: 'Lista, crea, renombra o borra ramas. Una rama es solo una etiqueta que apunta a un commit.',
      usage: ['git branch', 'git branch -v', 'git branch <nueva> [<inicio>]', 'git branch -m <vieja> <nueva>', 'git branch -d <rama>', 'git branch -D <rama>  (aunque no esté fusionada)', 'git branch -a   (también las remotas)', 'git branch -vv  (con su rama remota)', 'git branch -u origin/<rama>'],
    },
    switch: {
      what: 'Cambia de rama. Es la versión moderna y clara de checkout para ramas.',
      usage: ['git switch <rama>', 'git switch -c <nueva>', 'git switch -', 'git switch --detach <commit>'],
    },
    checkout: {
      what: 'El comando navaja suiza: cambia de rama, viaja a un commit (HEAD desacoplada) o recupera archivos.',
      usage: ['git checkout <rama>', 'git checkout -b <nueva>', 'git checkout <commit>', 'git checkout -- <archivo>'],
    },
    merge: {
      what: 'Une otra rama a la actual. Si se puede, solo adelanta la etiqueta (fast-forward); si no, crea un commit con dos padres.',
      usage: ['git merge <rama>', 'git merge --no-ff <rama>', 'git merge --abort'],
    },
    tag: {
      what: 'Pone un nombre fijo a un commit, por ejemplo una versión publicada. A diferencia de una rama, no se mueve.',
      usage: ['git tag', 'git tag v1.0 [<commit>]', 'git tag -a v1.0 -m "Versión 1"', 'git tag -d v1.0'],
    },
    stash: {
      what: 'Guarda tus cambios sin confirmar en un cajón y deja el directorio limpio. Luego los recuperas con pop.',
      usage: ['git stash', 'git stash push -m "mensaje"', 'git stash -u   (incluye los no seguidos)', 'git stash list', 'git stash pop', 'git stash apply', 'git stash drop', 'git stash show -p'],
    },
    'cherry-pick': {
      what: 'Copia los cambios de uno o varios commits y los aplica como commits nuevos en la rama actual. Mismo mensaje y autor, pero otro hash.',
      usage: ['git cherry-pick <commit>', 'git cherry-pick <a>..<b>      (varios seguidos)', 'git cherry-pick -x <commit>   (anota de dónde viene)', 'git cherry-pick --continue', 'git cherry-pick --skip', 'git cherry-pick --abort'],
    },
    rebase: {
      what: 'Recoloca tus commits encima de otra rama, copiándolos uno a uno. Deja el historial en línea recta, pero cambia los hashes: no lo uses con commits que ya has compartido.',
      usage: ['git rebase <rama>', 'git rebase --onto <nueva-base> <vieja-base>', 'git rebase --continue', 'git rebase --skip', 'git rebase --abort', 'git pull --rebase'],
    },
    clone: {
      what: 'Descarga un repositorio entero, con todos sus commits, y deja tu rama enlazada con la del remoto.',
      usage: ['git clone <url>'],
    },
    remote: {
      what: 'Gestiona los remotos: nombres cortos (como origin) para las URL de otras copias del repositorio.',
      usage: ['git remote -v', 'git remote add origin <url>', 'git remote remove <nombre>', 'git remote rename <viejo> <nuevo>', 'git remote show origin'],
    },
    fetch: {
      what: 'Descarga los commits nuevos del remoto y actualiza tus ramas remotas (origin/main...). No toca tus ramas ni tus archivos.',
      usage: ['git fetch', 'git fetch origin', 'git fetch --prune   (olvida las ramas borradas en el remoto)'],
    },
    pull: {
      what: 'git fetch + git merge: descarga lo nuevo de tu rama remota y lo integra en la tuya.',
      usage: ['git pull', 'git pull origin main', 'git pull --rebase'],
    },
    push: {
      what: 'Sube tus commits al remoto y mueve allí la rama. Se niega si el remoto tiene commits que tú no tienes.',
      usage: ['git push', 'git push -u origin main      (la primera vez: sube y enlaza)', 'git push origin <rama>', 'git push origin --delete <rama>', 'git push --tags', 'git push --force   (⚠ machaca el remoto)'],
    },
    help: {
      what: 'Muestra esta ayuda.',
      usage: ['git help', 'git help <comando>', 'git <comando> -h'],
    },
  };

  const soon = {};

  const shell = {
    ls: 'Lista los archivos (ls -a enseña también .git).',
    cat: 'Muestra el contenido de un archivo: cat quijote.txt',
    edit: 'Abre el editor: edit quijote.txt (también nano, vim o code).',
    echo: 'Escribe texto: echo "hola" > nuevo.txt  ·  echo "más" >> nuevo.txt',
    touch: 'Crea un archivo vacío.',
    rm: 'Borra un archivo del disco (sin pasar por git).',
    mv: 'Renombra un archivo en el disco (sin pasar por git).',
    clear: 'Limpia la consola (o Ctrl+L).',
    history: 'Lista los comandos que has escrito.',
    pista: 'En una misión, da una pista.',
    colega: 'Simula que Alex, de tu equipo, sube un commit al remoto (colega rama <nombre> lo sube en una rama nueva).',
  };

  return { groups, git, soon, shell };
});
