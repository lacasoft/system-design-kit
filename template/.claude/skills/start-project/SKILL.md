---
name: start-project
description: Úsalo cuando el diseño está cerrado y la persona quiere pasar al código ("arranquemos el proyecto", "crea el repo", "vamos a construirlo") — crea la carpeta del proyecto, instala dev-starter-kit con el stack que decidió el diseño y lo deja enlazado a design.md, para que la primera sesión de código importe el diseño sin pasos intermedios.
argument-hint: "[carpeta del proyecto] [stack]"
---

# /start-project — del diseño cerrado al proyecto de código

Conectas este diseño con [dev-starter-kit](https://github.com/lacasoft/dev-starter-kit) en un solo paso. Lo que antes hacía la persona a mano (crear la carpeta, instalar el kit de código, abrir Claude con `--add-dir` e importar el diseño) lo hace un comando, y la primera sesión del proyecto de código importa el diseño sola.

Las rutas de esta skill (`./design.md`, `.claude/…`) son relativas a la raíz del proyecto de diseño, donde está `CLAUDE.md`.

## 1. ¿Está cerrado?
Corre `node .claude/helpers/design-status.cjs`.
- **Cerrado:** sigue.
- **En borrador:** ofrece cerrarlo primero con `/design-close`: el proyecto de código importa un contrato, no un borrador. Si la persona decide arrancar igual, sigue con `--allow-draft` y dile que el proyecto de código lo anotará como diseño en borrador.

## 2. Carpeta y stack: propón, y confirma en una sola pregunta
- **Carpeta.** Si la persona no la dio, propón una hermana de esta: `../<nombre>`, con el nombre de esta carpeta sin el sufijo `-system`, `-design` o `-diseno`, o con el título del diseño en minúsculas y con guiones. Puede ser una carpeta que ya existe: dev-starter-kit se instala sobre un repo con código sin pisar nada.
- **Stack.** Sale de lo que el diseño **decidió**, en *Decisiones clave* y *Arquitectura inicial*, nunca de una preferencia tuya. Tradúcelo a los stacks de dev-starter-kit:

  | Categoría | Stacks |
  |---|---|
  | backend | `nestjs`, `express`, `fastapi`, `django`, `php`, `spring`, `dotnet` |
  | frontend | `angular`, `react`, `nextjs` |
  | mobile | `react-native`, `flutter` |
  | blockchain | `solidity` |

  - Una sola pieza: `backend/nestjs`.
  - Varias (monorepo), una por carpeta: `backend/nestjs:apps/api,frontend/nextjs:apps/web`. Las carpetas siguen los nombres de la ficha de responsabilidades.
  - Si el diseño no decidió la tecnología, o decidió una que no está en la tabla, dilo y pregunta. No elijas por la persona.
- **Pi Agent:** si este proyecto usa la capa de Pi (`.pi/` existe), agrega `--pi`.

Ejemplo de la pregunta:

```text
Creo el proyecto en ../anfitrion con dev-starter-kit:
  backend/nestjs:apps/api, frontend/nextjs:apps/web   (Decisiones: D3 y D7)
¿Lo creo así?
```

## 3. Crear
Con la confirmación:

```bash
node .claude/helpers/design-status.cjs start --dir <carpeta> --stack <stacks> [--pi] [--allow-draft]
```

El helper crea la carpeta, inicia git si no hay repo e instala dev-starter-kit con `--design <ruta de este design.md>`. Con eso, el kit de código:
- guarda de dónde viene el diseño y le da a Claude Code acceso de lectura a esta carpeta, sin `--add-dir`;
- en la primera sesión le indica a Claude que importe el diseño con `/project-context` antes que cualquier otra cosa: requisitos, límites y fallas a `CLAUDE.project.md`, y un ADR por decisión;
- en sesiones siguientes, si este diseño se reabre y se vuelve a cerrar, avisa que hay que reimportarlo.

El helper también anota `project: <carpeta>` en el front matter de `design.md`.

Para ver el comando sin correrlo, agrega `--print`. El instalador descarga dev-starter-kit de GitHub. Para usar una copia local: `DEV_STARTER_KIT=<carpeta del kit> node .claude/helpers/design-status.cjs start …`.

## 4. Entrega
Dos líneas: dónde quedó el proyecto y el único paso que falta, que es abrirlo (`cd <carpeta> && claude`, o `pi` con `--pi`). En esa sesión, Claude empieza importando el diseño.

Si el instalador falla, muestra el error tal cual y el comando (`--print`) para correrlo a mano. No lo reintentes con otras opciones sin preguntar.

## Sin este paso
Para un proyecto que ya tiene dev-starter-kit (3.1 o superior), el camino manual sigue funcionando: en el proyecto de código, `claude --add-dir <esta carpeta>` y ahí `/project-context <ruta>/design.md`. En Pi, `/skill:project-context <ruta>/design.md`.
