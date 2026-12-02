# Dojo.git

Un dojo para aprender git escribiendo comandos de verdad. Tecleas en una consola como si fuera una terminal y ves en directo qué le pasa a cada archivo y a cada commit.

- **Misiones:** once retos guiados, del primer commit a trabajar en equipo con un remoto. Cada paso se comprueba solo, por el resultado y no por escribir el comando exacto: si llegas por otro camino, los pasos anteriores cuentan como hechos. Hay pistas y, al terminar todas, un certificado descargable.
- **Examen:** situaciones reales, de menor a mayor dificultad, en una versión corta (10 ejercicios) o completa (20). Cada una cuenta el problema y lo que se espera conseguir, pero no cómo: se comprueba el resultado, así que vale cualquier camino. Las pistas restan puntos y al final hay una nota sobre 10.
- **Modo libre:** una carpeta con tres textos clásicos y toda la libertad para crear ramas, fusionarlas o romperlo todo.
- **Las tres áreas:** directorio de trabajo, staging y repositorio, con cada archivo marcado como nuevo, modificado, borrado, sin seguimiento o en conflicto.
- **Historial:** grafo con ramas, fusiones, tags, HEAD y los commits huérfanos que solo recuerda el reflog. Mayús+clic compara dos commits.
- **Diferencias** línea a línea, con lo que cambia dentro de cada línea resaltado.
- **Remoto simulado:** un «servidor» dentro del navegador con `clone`, `fetch`, `pull` y `push`, y una compañera de equipo, Alex, que sube commits cuando escribes `colega` (o pulsas «Push de Alex»). Así se ve por qué un push se rechaza y cómo lo arregla un pull.
- **Explicaciones:** tras cada comando, una línea cuenta qué ha pasado por dentro. Se pueden desactivar.

| Misión | Qué enseña |
|---|---|
| 🌱 Tu primer commit | `init`, `status`, `add`, `commit` y las tres áreas |
| 🔍 Ver las diferencias | `diff` y `diff --staged` |
| ↩️ Deshacer sin miedo | `restore` y `restore --staged` |
| 🌿 Ramas | `branch`, `switch` y cómo HEAD sigue a la rama |
| 🔀 Fusionar ramas | `merge`: fast-forward y fusión de tres bandas |
| ⚔️ Resolver un conflicto | Marcadores de conflicto, `add` y commit de fusión |
| 🕵️ El commit perdido | `reflog`, `reset --hard` y `reset --soft` |
| 🍒 Coger solo una cereza | `cherry-pick`: copiar un commit suelto de otra rama |
| 📏 Historia en línea recta | `rebase` y por qué cambia los hashes |
| ☁️ Sube tu trabajo | `remote add`, `push -u` y las ramas remotas (`origin/main`) |
| 🤝 Trabajo en equipo | `clone`, push rechazado, `pull` (fetch + merge) y `push` |

El examen va de crear el repositorio a recuperar commits perdidos, publicar un *hotfix* sobre una versión etiquetada o sacar una contraseña del historial. Cada ejercicio vale 5 puntos y cada pista resta uno (como mínimo se ganan 2 si se resuelve); saltarlo vale 0. Durante el examen no hay explicaciones: solo los mensajes que daría git. El botón «Comprobar» marca qué criterios se cumplen ya, sin penalizar.

## Comandos

`init`, `config`, `status`, `add`, `commit` (`-m`, `-a`, `--amend`, `--allow-empty`), `log` (`--oneline`, `--graph`, `--all`, `-n`, rangos `a..b`), `diff` (`--staged`, entre commits, por archivo), `show` (también `rev:archivo`), `blame`, `reflog`, `restore`, `reset` (`--soft`, `--mixed`, `--hard`), `revert`, `rm`, `mv`, `clean`, `branch`, `switch`, `checkout` (incluida HEAD desacoplada), `merge` (con conflictos y `--abort`), `tag`, `stash` (`push`, `pop`, `apply`, `list`, `show`, `drop`), `cherry-pick` y `rebase` (con `--continue`, `--skip` y `--abort`), `clone`, `remote`, `fetch`, `pull` (también `--rebase`), `push` (`-u`, `--force`, `--delete`, `--tags`) y `help`.

`git status` y `git branch -vv` dicen cuántos commits llevas de ventaja o de retraso respecto a la rama remota, y `git switch rama` crea la rama local si solo existe en el remoto, como en git de verdad.

Las revisiones admiten hashes cortos, ramas, ramas remotas (`origin/main`), tags, `HEAD~2`, `HEAD^2` y `HEAD@{1}`.

En la consola también hay `ls`, `cat`, `echo "…" > archivo`, `echo "…" >> archivo`, `touch`, `rm`, `mv`, `edit` (abre un editor), `clear`, `history`, `pista` y `colega`. Los comandos se encadenan con `&&`, y Tab autocompleta.

No están (todavía): `rebase -i`, `merge --squash`, `add -p` ni los submódulos.

## Cómo funciona

El motor imita el modelo de datos de git: blobs y commits identificados por SHA-1, ramas y tags como simples punteros, HEAD, índice y reflog. El hash de cada blob es el mismo que daría `git hash-object`. Las fusiones son de tres bandas, a partir del ancestro común, y los diffs se calculan con LCS. `cherry-pick` y `rebase` reutilizan esa fusión: aplican lo que cambió un commit respecto a su padre encima de otro commit, conservando el autor original.

El remoto es otro almacén de objetos dentro del mismo estado (`server[url]`). Tu repositorio solo sabe de él a través de las ramas remotas, que se actualizan con `clone`, `fetch`, `pull` y `push`; por eso, cuando Alex sube algo, no lo ves hasta hacer `fetch`.

Los mensajes imitan a los de git en español. Todo el estado es JSON y se guarda solo en `localStorage`: nada sale del navegador.

```
index.html             maquetación
css/app.css            estilos (comparte paleta y tema con el portfolio)
js/texts.js            textos de dominio público
js/docs.js             ayuda de cada comando y chuleta
js/git.js              motor de git, sin DOM: se puede probar con Node
js/missions.js         misiones: escenario, pasos comprobables y pistas
js/exam.js             examen: situaciones, criterios de resultado, pistas y puntuación
js/graph.js            disposición del grafo por carriles y dibujo en SVG
js/app.js              interfaz, editor y certificado
tests/                 pruebas del motor, de las misiones y del examen
```

Textos: Cervantes (*Don Quijote*), Calderón (*La vida es sueño*), Jorge Manrique (*Coplas por la muerte de su padre*) y Bécquer (*Rimas*).

## Ejecutar

Es una página estática: sírvela con cualquier servidor local.

```bash
npx serve .        # o: python -m http.server
```

## Pruebas

```bash
node tests/git.test.js
node tests/missions.test.js
node tests/exam.test.js
```

Las del motor comprueban el SHA-1 con vectores de referencia, el hash de los blobs frente a git real, y cada comando: ramas, fast-forward, fusión con conflicto, `reset`, `reflog`, `stash`, `blame`... Las de misiones resuelven cada misión con su solución y también por caminos alternativos (otros nombres de rama, otros mensajes, saltarse un paso de «mira con…», equivocarse y corregir), y verifican que todos los pasos se marcan. Las del examen comprueban que ningún ejercicio empieza resuelto, que su solución lo resuelve y que los atajos tramposos (un `commit -a` de más, un `push --force`, un merge donde se pedía historia lineal...) no cuentan.

## Publicar una versión nueva

GitHub Pages deja que el navegador guarde los archivos 10 minutos. Si cambias el JS o el CSS, **sube el número `?v=` de los `<link>` y `<script>` en `index.html`** para que nadie reciba una mezcla de archivos nuevos y viejos.
