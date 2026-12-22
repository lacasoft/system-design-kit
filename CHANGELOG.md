# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/) y [SemVer](https://semver.org/).

## [No publicado]

## [1.7.0] - 2026-12-22

Ningún diseño se queda en borrador, un documento ya escrito se recibe y se revisa, y el paso al código es un solo comando.

### Notas de actualización
- `npx -y github:lacasoft/system-design-kit#v1.7.0 --update --yes`. `design.md` no se toca y sigue siendo válido. Los documentos que marcabas a mano como `vigente` o `aprobado` cuentan como cerrados.
- `/start-project` necesita dev-starter-kit 3.9.0 (la versión que entiende `--design`).

### Added
- **`/design-close`: cerrar el documento.** Con todas las secciones llenas, la sesión y la línea de estado (`📐 7/7 · por cerrar`) lo proponen.
  - `design-status.cjs close-check` lista con su línea cada supuesto sin confirmar, cada propuesta sin aprobar `(propuesto)`, cada pendiente escrito ("por validar", "por definir", "TBD"), cada viñeta de un bloque "Preguntas abiertas" y cada hallazgo cuyo estado dice "pendiente" en cualquier parte ("suscripción pendiente"). No cuenta lo tachado, lo citado como código ni lo aceptado (`(supuesto aceptado)`, `(riesgo aceptado)`, o un bloque de preguntas que declara lo restante como riesgo aceptado). Probado contra un diseño real de 842 líneas: encontró 40 puntos abiertos, contra 27 de la primera versión.
  - Con un `backlog.md`, la skill también lleva al diseño lo que los sprints dejaron marcado "→ /design".
  - La skill los resuelve con la persona de 3 a 5 por tanda: resuelto, aceptado como riesgo o fuera de alcance.
  - `close` solo cierra sin bloqueos: `status: cerrado` (`closed` en inglés), `version`, `closed` y `updated`. `reopen` vuelve a borrador, y el siguiente cierre sube la versión (1.0 → 1.1).
  - Editar un documento cerrado avisa que el cambio lo reabre, en Claude Code y en Pi.
- **`/design-import`: recibir un documento ya escrito.** Un `system.md` (o `system-design.md`, `design-doc.md`, o un `design.md` sin marcas) se convierte a `design.md` con sus palabras. El original se guarda y el documento se revisa contra el criterio de cada sección: completa, parcial o ausente, qué falta y qué se contradice. La recepción queda en *Revisión con IA*. El aviso de inicio de sesión y el instalador lo detectan.
- **`/start-project`: del diseño cerrado al proyecto de código, sin pasos intermedios.** Propone la carpeta y el stack a partir de lo que decidió el diseño y, al confirmar, `design-status.cjs start` crea la carpeta, inicia git e instala dev-starter-kit con `--design`. La primera sesión de código importa el diseño sola, sin `--add-dir`, y `design.md` anota `project:`. `--print` muestra el comando y `DEV_STARTER_KIT=<carpeta>` usa una copia local del kit.
- **Un kit que ayuda, no que restringe.** Scraping, automatización de navegador, APIs no documentadas, ingeniería inversa y técnicas antibloqueo se diseñan como cualquier otra integración, sin vetos ni condiciones que la persona no puso.
  - El catálogo de componentes suma el **extractor** y la **capa antibloqueo**, con su ficha.
  - La lente `fallas` busca la fragilidad de la extracción: cambios de estructura, bloqueos, desafíos y sesiones.
  - La revisión no trata un patrón como hallazgo, y el riesgo legal no entra salvo que la persona lo pida.

### Changed
- **`.env` y `.env.local`.** `.env` (y `.env.development`, `.env.production`, `.env.staging`, `.env.test`) no se lee ni se edita. `.env.local` y `.env.*.local` sí: Claude los crea, edita y usa. Antes, `Read(./.env.*)` bloqueaba también `.env.local`. El instalador agrega `.env`, `.env.local` y `.env.*.local` al `.gitignore`.
- El aviso de diseño completo ya no da el comando manual (`claude --add-dir` + `/project-context`): guía a cerrar y después a `/start-project`. El camino manual sigue documentado en el README y en la skill.

## [1.6.0] - 2026-11-03

### Notas de actualización
- `npx -y github:lacasoft/system-design-kit#v1.6.0 --update --yes`. `design.md` no se toca y sigue siendo válido.

### Added
- **Un límite es una intención hasta que algo lo comprueba.** En *Contextos y propiedad*, `/design` pide, solo para los límites críticos (dinero, permisos, datos personales), una línea sobre cómo se protegerán: una regla de dependencias en el código, permisos por esquema en la base o un contrato entre servicios. Carpetas, módulos o servicios separados no impiden que otro cruce el límite.
- **La lente `limites` busca aislamientos que se dan por hechos** porque cada parte tiene su carpeta, su módulo del framework o su servicio, sin decir cómo se protege el límite crítico.
- Con dev-starter-kit 3.6, la skill `architecture-tests` convierte esos límites en reglas del lint o de los tests que fallan si alguien los cruza.

## [1.5.0] - 2026-11-03

### Notas de actualización
- `npx -y github:lacasoft/system-design-kit#v1.5.0 --update --yes`. `design.md` no se toca y sigue siendo válido.

### Added
- **Catálogo de componentes candidatos** (`.claude/skills/design/componentes.md`).
  - Cubre API, caso de uso, coordinador, gestor de trabajos, worker, planificador, reglas, aprobaciones, adaptador, verificación, conciliación, supervisión, repositorio, mensajería, observabilidad y modelo de IA.
  - De cada pieza dice de qué es responsable, hasta dónde llega, cuándo hace falta y cuándo sobra o se combina con otra.
  - Agrega señales de sobreingeniería y qué precisar cuando hay un modelo de IA: su salida es una sugerencia hasta que se confirma, y los documentos externos no amplían sus permisos.
  - `/design` lo consulta cuando la persona duda o propone una pieza por costumbre, y la lente `limites` se apoya en él. La skill lo lee solo cuando hace falta, en Claude y en Pi.
- **Contextos y propiedad en *API y modelo de datos*.** Solo cuando hay más de un dueño de reglas o de datos: una tabla con cada contexto, sus reglas, los datos de los que es dueño, sus contratos y lo que usa de otros.
  - Ninguna entidad se escribe desde dos contextos.
  - Un contexto no es una tabla ni un servicio desplegado; varios pueden vivir en un solo despliegue.
  - La lente `limites` busca entidades escritas desde dos contextos.

### Fixed
- **En Pi, el aviso de diseño completo sugería `claude --add-dir`.** Ahora dice `/skill:project-context <ruta>/design.md`, tanto al iniciar la sesión como en el informe de `design-status.cjs`. En Claude no cambia.
- **En Pi, el catálogo podía quedar sin leer:** una instrucción de leer un archivo auxiliar, escrita a media frase, se salta. La skill `design` ahora pide leer `componentes.md` con su ruta completa.
- **WSL con Node de Windows:** el instalador fallaba con `EPERM` en `C:\Windows`, porque CMD no acepta la carpeta de WSL y se cambia ahí. Ahora lo detecta antes de escribir nada y explica qué hacer: instalar Node dentro de WSL y comprobar `command -v node npx`.

## [1.4.0] - 2026-11-03

Diseños que dicen quién hace qué y dónde termina cada pieza, con fallas pensadas por flujo. Funciona igual en Claude Code y en Pi Agent.

### Notas de actualización
- `npx -y github:lacasoft/system-design-kit#v1.4.0 --update --yes` trae las skills nuevas. `design.md` no se toca y sigue siendo válido: no hay secciones nuevas. Para sumar la ficha a un diseño existente, `/design architecture` amplía la sección sin reescribirla, y lo mismo `/design failures` con los flujos.
- Los diseños nuevos traen en *Arquitectura* y *Escenarios de falla* la guía nueva de cada sección.

### Added
- **Ficha de responsabilidades en *Arquitectura*.**
  - Por componente: de qué es responsable, qué le queda fuera, de qué estado es dueño (su fuente de verdad) y cómo se ejecuta (síncrono, asíncrono, programado o manual).
  - La sección cuenta como completa cuando cada componente tiene responsabilidad, límite y dueño del estado, y ninguna regla de negocio vive en la API ni en un adaptador.
  - Para los componentes de flujos críticos o con efectos externos, una ficha profunda: entradas y salidas, límite transaccional, duplicados y resultado desconocido, recuperación y observabilidad.
- **Flujos críticos en *Escenarios de falla*.**
  - De 1 a 3 flujos con su intención, el resultado esperado y cuándo terminan.
  - Por paso: qué falla, cómo se detecta, qué efecto queda (**hecho, pendiente o desconocido**), quién recupera y con qué evidencia se cierra.
  - Suma situaciones que antes no se preguntaban: resultado incierto tras un timeout, eventos fuera de orden, cambios concurrentes, aprobación sobre información vieja, caso sin responsable o con plazo vencido, y recuperación tras un reinicio.
- **Lente `limites` en `/design-review`.** Busca:
  - responsabilidades duplicadas o sin dueño;
  - componentes que deciden, ejecutan y verifican a la vez;
  - reglas de negocio en la API, en adaptadores o en procesos programados;
  - estado con dos fuentes de verdad;
  - límites artificiales;
  - colas, workers o servicios sin un requisito que los pida;
  - salidas de IA tratadas como hechos.

  Su mitigación mínima es mover una regla a su dueño, o unir o separar dos piezas, sin rediseñar. La lente `fallas` incorpora las situaciones nuevas.
- **Reglas del kit** (*Responsabilidades y límites*): cada pieza responde a un requisito, y un monolito con módulos bien delimitados es una respuesta válida.
- `validate`: la lista de lentes del README tiene que coincidir con la de la skill.

## [1.3.0] - 2026-10-30

### Notas de actualización
- `npx -y github:lacasoft/system-design-kit#v1.3.0 --update --yes` añade la skill. `design.md` no se toca.

### Added
- **`/task-planner`: backlog del producto y planificación de sprints, como lo haría un Product Owner.** Es opcional y no forma parte de la entrevista de `/design`: se usa cuando hay que planificar el trabajo y presentarlo al equipo, durante toda la vida del diseño.
  - **Historias de usuario** (*Como [rol], quiero [acción], para [beneficio]*) con los roles de los actores del diseño, cortadas en vertical.
  - Cada una con 2 a 5 criterios en **Dado / Cuando / Entonces** (camino principal, errores y escenarios de falla, no funcionales con su número), revisión INVEST, tareas técnicas, habilitadores y su **origen** en `design.md`. Lo que el diseño no dice va a *Preguntas abiertas*.
  - Prioridad MoSCoW propuesta con su razón; la persona decide. **No estima:** la columna queda para el planning del equipo.
  - **Varios sprints, sin reescribir nada:**
    - `backlog.md` es el backlog vivo del producto: cada historia una vez, con estado e ID estable. Las historias se descartan con su porqué; nunca se borran.
    - Cada sprint queda en `sprints/sprint-NN.md`, con su plan y su cierre. Un sprint cerrado ya no se edita.
  - **Aprende de cada sprint:**
    - Antes de planificar el siguiente, cierra el abierto: resultado de cada historia, objetivo cumplido, retrospectiva y huecos del diseño.
    - Los aprendizajes accionables se acumulan en `backlog.md`, y el siguiente plan dice cuáles aplicó.
    - Si el equipo estima, usa el ritmo observado como referencia.
  - **Sigue al diseño:** los requisitos nuevos se vuelven historias nuevas, y las historias cuyo origen cambió o quedó tachado quedan en `revisar`.
  - Argumentos: un objetivo (cierra y planifica), `cerrar`, `actualizar` o `refinar H-07`. Nunca modifica `design.md`.
- **`design-status.cjs sprints`**: dice qué sprint está abierto, cuál es el siguiente archivo (lo numera el helper, no el modelo) y los estados del backlog. El informe de `design-status.cjs` avisa si hay un sprint abierto.

## [1.2.0] - 2026-10-29

Soporte opcional para [Pi Agent](https://github.com/earendil-works/pi) ≥ 1.4.0. Para Claude Code no cambia nada.

### Notas de actualización
- `npx -y github:lacasoft/system-design-kit#v1.2.0 --update --yes` trae los cambios de las skills y de `design-status.cjs`. Para sumar Pi, agrega `--pi`; desde ese momento `--update` la recuerda.

### Added
- **Revisión sin escrituras en Pi (`pi --review`)**: deja solo `read`, `grep`, `find`, `ls` y `design_status`, bloquea cualquier otra herramienta (también MCP, codemode o la de otra extensión) y le dice al modelo que la revisión es la respuesta. Sin la extensión, Pi rechaza la opción y no arranca.
- **Estado del diseño en Pi**: al iniciar, recargar o compactar la sesión, el mismo estado que da el hook de inicio de Claude entra al contexto de Pi. La herramienta de solo lectura `design_status` muestra el informe, para el modo revisión, donde no hay bash.
- **Guard de `design.md` en Pi**: tras cada `write`/`edit` de `design.md`, y tras cualquier `bash` que lo modifique, la extensión revisa las marcas de sección y avisa al modelo si se perdió alguna. En las pruebas con Sonnet, el modelo escribió `design.md` con un script en 2 de 3 repeticiones.
- `design-status.cjs` exporta `hookMessage`, `report`, `guardReason` y `load` para la extensión. Dentro de Pi (`PI_CODING_AGENT=true`), sus sugerencias usan `/skill:<nombre>` y `pi --review`.
- README: sección *También con Pi Agent* con requisitos, equivalencias, confianza del proyecto, privacidad y los modelos probados.

### Changed
- Las reglas y `design-review` ya no asumen plan mode: nombran también `pi --review` y la herramienta `design_status`.
- Las skills nombran el documento como `./design.md` y aclaran que sus rutas son relativas a la raíz del proyecto. Pi le dice al modelo que las referencias de una skill son relativas a la carpeta de la skill, y un modelo más pequeño (qwen3 8B) buscaba `design.md` en `.claude/skills/design/`.

### Base para Pi Agent (incluida en esta versión)
- **Base para Pi Agent (`--pi`)**: primera parte del soporte para [Pi Agent](https://github.com/earendil-works/pi) ≥ 1.4.0. Es una capa aditiva: sin `--pi` el instalador hace exactamente lo de antes. Con `--pi`:
  - `.pi/settings.json` carga las skills desde `.claude/skills`, sin copias. Si el archivo ya existe se fusiona, y si no es JSON válido no se toca.
  - `.pi/extensions/system-design-kit.ts` expande los `@imports` de `CLAUDE.md`, que Pi lee pero no resuelve. Sin esto, el modelo vería la línea `@design.md` en lugar del documento. La expansión la hace `.claude/helpers/claude-imports.cjs` con las reglas de Claude Code (rutas relativas al archivo, hasta 5 saltos, sin ciclos, fuera del código) y nunca incluye archivos de entorno reales ni nada de `~/.ssh` o `~/.aws`.
  - La barra de estado de Pi muestra `📐 design-kit` cuando la capa está activa.
  - El manifiesto registra la capa, así que `--update` la recuerda.
  - Al terminar, el instalador explica la confianza del proyecto, `PI_TELEMETRY=0` y por qué conviene instalar ripgrep y fd.
- CI: job que prueba la capa dentro de Pi 1.4.0 real con su proveedor simulado, sin modelo ni API key: imports, estado, modo revisión (hash del proyecto intacto) y guard.

## [1.1.0] - 2026-10-26

### Added
- **Del diseño al código.** Cuando no queda ninguna sección pendiente, el aviso de inicio de sesión (y `design-status.cjs`) da el comando exacto para importar el diseño en el proyecto de código: `claude --add-dir <carpeta>` y `/project-context <ruta>/design.md` con dev-starter-kit ≥ 3.1, que lo traslada a `CLAUDE.project.md` y crea un ADR por decisión.
- **`/design-diagram html <diagrama>`**: HTML interactivo para presentar, generado por la skill opcional [archify](https://github.com/tt-a1i/archify) a partir del Mermaid de `design.md`, que sigue siendo la fuente de verdad. archify se revisó y se probó con este kit (v3.2.0: Apache-2.0, gratuito, sin cuenta ni API key, local salvo una consulta de actualizaciones que se puede apagar); el README da el comando de instalación por proyecto, con versión fija y sin telemetría. El instalador ignora `.archify/`, donde archify deja sus borradores y recibos.

## [1.0.0] - 2026-10-18

Primera versión: taller de System Design para Claude Code.

### Added
- **`design.md`** con 8 secciones (requisitos, fuera de alcance, escala y supuestos, API y modelo de datos, arquitectura inicial, decisiones y tradeoffs, escenarios de falla, revisión con IA), en español o inglés. Las marcas `<!-- section:<id> -->` son el contrato con skills y hooks, así que los títulos se pueden retocar.
- **Skills**: `design` (entrevista una pregunta a la vez, en modo coach), `estimate` (capacidad con la aritmética a la vista), `design-diagram` (Mermaid dentro de `design.md`, derivado del texto y verificado contra él) y `design-review` (revisión acotada para plan mode: hasta N escenarios con mitigación mínima y tradeoff, sin rediseñar ni editar).
- **Hooks**: al abrir sesión, el estado del documento y la sección siguiente, con el aviso de pasar a revisión en plan mode cuando hay requisitos, escala y arquitectura inicial. Tras cada edición de `design.md`, un guard que avisa a Claude si se perdió una marca o el orden de las secciones. Statusline con el avance.
- **Instalador** zero-dep: copia la capa del kit con manifiesto (`--update` no pisa lo editado), compone `CLAUDE.md` con un bloque gestionado que importa las reglas y `design.md`, crea `design.md` sin tocarlo nunca si ya existe, y actualiza `.gitignore`.
- `npm run validate` y tests con `node:test`; CI en cada PR.
