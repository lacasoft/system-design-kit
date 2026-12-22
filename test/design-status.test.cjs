// Tests del helper: es el contrato entre design.md, las skills y los hooks.
const { test } = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const HELPER = path.join(__dirname, "..", "template", ".claude", "helpers", "design-status.cjs");
const { parse, render, lintMermaid, SECTIONS } = require(HELPER);

function rellenar(txt, ids) {
  for (const id of ids) txt = txt.replace(new RegExp(`(<!-- section:${id} -->\\n<!--.*-->\\n)_⏳ (Pendiente|Pending)_`), `$1- contenido de ${id}`);
  return txt;
}
// `env` permite simular que el helper corre dentro de Pi (PI_CODING_AGENT=true); por defecto, Claude.
function correr(action, design, input = {}, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "design-"));
  if (design !== null) fs.writeFileSync(path.join(dir, "design.md"), design);
  const { PI_CODING_AGENT, ...base } = process.env;
  const r = spawnSync("node", [HELPER, action], {
    input: JSON.stringify(typeof input === "function" ? input(dir) : input),
    encoding: "utf8",
    env: { ...base, CLAUDE_PROJECT_DIR: dir, ...env },
  });
  fs.rmSync(dir, { recursive: true, force: true });
  return { code: r.status, out: r.stdout || "" };
}

test("la plantilla, en es y en, tiene las 8 secciones en orden y ninguna hecha", () => {
  for (const language of ["es", "en"]) {
    const st = parse(render({ title: "X", language }));
    assert.deepEqual(st.errors, []);
    assert.equal(st.language, language);
    assert.deepEqual(st.sections.map((s) => s.id), SECTIONS.map((s) => s.id));
    assert.ok(st.sections.every((s) => !s.done));
  }
});

test("los títulos van en el idioma del documento", () => {
  assert.match(render({ title: "X", language: "es" }), /^## Escala y supuestos$/m);
  assert.match(render({ title: "X", language: "en" }), /^## Scale and assumptions$/m);
});

test("una sección con contenido cuenta como hecha y marca la siguiente", () => {
  const st = parse(rellenar(render({ title: "X" }), ["requirements"]));
  assert.ok(st.sections[0].done);
  assert.equal(st.next.id, "out-of-scope");
  assert.equal(st.readyForReview, false);
});

test("con requisitos, escala y arquitectura está lista para revisión", () => {
  const st = parse(rellenar(render({ title: "X" }), ["requirements", "scale", "architecture"]));
  assert.equal(st.readyForReview, true);
});

test("detecta marcas perdidas, duplicadas o fuera de orden", () => {
  const base = render({ title: "X" });
  assert.match(parse(base.replace("<!-- section:failures -->", "")).errors.join(), /falta la marca <!-- section:failures -->/);
  assert.match(parse(base + "\n<!-- section:scale -->\n").errors.join(), /aparece 2 veces/);
  const swapped = base.replace("<!-- section:requirements -->", "@@").replace("<!-- section:scale -->", "<!-- section:requirements -->").replace("@@", "<!-- section:scale -->");
  assert.match(parse(swapped).errors.join(), /orden/);
});

test("un título retocado no rompe nada: mandan las marcas", () => {
  const st = parse(render({ title: "X" }).replace("## Requisitos", "## Requisitos del MVP"));
  assert.deepEqual(st.errors, []);
});

test("lint de Mermaid: acepta un diagrama válido y atrapa los errores típicos", () => {
  const bien = "```mermaid\nflowchart LR\n  api[\"API\"] --> db[(\"DB\")]\n```";
  assert.deepEqual(lintMermaid(bien).problems, []);
  assert.match(lintMermaid("```mermaid\nflowchat LR\n  a --> b\n```").problems.join(), /tipo de diagrama/);
  assert.match(lintMermaid("```mermaid\nflowchart LR\n  a[\"API] --> b\n```").problems.join(), /comillas/);
  assert.match(lintMermaid("```mermaid\nflowchart LR\n  db[(\"DB\") --> b\n```").problems.join(), /desbalanceados/);
});

test("hook: sin design.md propone /design", () => assert.match(correr("hook", null).out, /\/design/));
test("hook: dice la siguiente sección", () => assert.match(correr("hook", render({ title: "X" })).out, /Siguiente: Requisitos/));
test("hook: sugiere plan mode cuando está listo para revisión", () => {
  const out = correr("hook", rellenar(render({ title: "X" }), ["requirements", "scale", "architecture"])).out;
  assert.match(out, /claude --permission-mode plan/);
  assert.match(out, /\/design-diagram architecture/, "sin diagrama todavía, lo sugiere");
});
test("hook: no repite tras una compactación", () => assert.equal(correr("hook", render({ title: "X" }), { source: "compact" }).out, ""));

test("guard: avisa a Claude si una edición rompió la estructura de design.md", () => {
  const roto = render({ title: "X" }).replace("<!-- section:decisions -->", "");
  const r = correr("guard", roto, (dir) => ({ tool_input: { file_path: path.join(dir, "design.md") } }));
  const d = JSON.parse(r.out);
  assert.equal(d.decision, "block");
  assert.match(d.reason, /section:decisions/);
});
test("guard: calla si la estructura está bien o si el archivo editado es otro", () => {
  assert.equal(correr("guard", render({ title: "X" }), (dir) => ({ tool_input: { file_path: path.join(dir, "design.md") } })).out, "");
  const roto = render({ title: "X" }).replace("<!-- section:decisions -->", "");
  assert.equal(correr("guard", roto, (dir) => ({ tool_input: { file_path: path.join(dir, "notas.md") } })).out, "");
});

test("statusline muestra el avance", () =>
  assert.match(correr("statusline", rellenar(render({ title: "X" }), ["requirements"])).out, /📐 1\/7 · siguiente: Fuera de alcance/));

test("hook: con el diseño completo no lo deja en borrador: guía al cierre y después al código", () => {
  const todas = ["requirements", "out-of-scope", "scale", "api-data-model", "architecture", "decisions", "failures"];
  const out = correr("hook", rellenar(render({ title: "X" }), todas)).out;
  assert.match(out, /Diseño completo, pero sigue en borrador/);
  assert.match(out, /\/design-close/);
  assert.match(out, /\/start-project/);
  assert.doesNotMatch(out, /--add-dir/, "el traspaso ya no pide pasos a mano");
});
test("hook: sin el diseño completo no ofrece el traspaso", () =>
  assert.doesNotMatch(correr("hook", rellenar(render({ title: "X" }), ["requirements"])).out, /project-context/));

// ---- dentro de Pi Agent: mismas sugerencias, con su sintaxis ----
const enPi = { PI_CODING_AGENT: "true" };
test("en Pi, el hook propone /skill:design y la revisión con pi --review", () => {
  assert.match(correr("hook", null, {}, enPi).out, /\/skill:design/);
  const out = correr("hook", rellenar(render({ title: "X" }), ["requirements", "scale", "architecture"]), {}, enPi).out;
  assert.match(out, /→ \/skill:design out-of-scope/);
  assert.match(out, /pi --review, y ahí \/skill:design-review <foco>/);
  assert.doesNotMatch(out, /permission-mode/);
});
test("en Pi, el informe usa la misma sintaxis", () => {
  const out = correr("report", rellenar(render({ title: "X" }), ["requirements", "scale", "architecture"]), {}, enPi).out;
  assert.match(out, /\(\/skill:design out-of-scope\)/);
  assert.match(out, /pi --review → \/skill:design-review/);
});

// ---- sprints de /task-planner ----
function conSprints(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "design-sprints-"));
  fs.writeFileSync(path.join(dir, "design.md"), render({ title: "X" }));
  for (const [f, c] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), c);
  }
  const { PI_CODING_AGENT, ...base } = process.env;
  const r = (action) => spawnSync("node", [HELPER, action], { encoding: "utf8", env: { ...base, CLAUDE_PROJECT_DIR: dir } }).stdout;
  return { dir, r };
}
const BACKLOG = "| ID | Historia | Prioridad | Estado | Origen |\n|---|---|---|---|---|\n| H-01 | a | Must | hecha · sprint 1 | x |\n| H-02 | b | Must | sprint 2 | x |\n| H-03 | c | Should | pendiente | x |\n| H-04 | d | Could | pendiente | x |\n";

test("sprints: sin sprints, el siguiente es el 01", () => {
  const { dir, r } = conSprints({});
  assert.match(r("sprints"), /Sin sprints todavía\.\nSiguiente plan: sprints\/sprint-01\.md/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("sprints: distingue cerrados de abiertos y numera el siguiente sin pisar ninguno", () => {
  const { dir, r } = conSprints({
    "sprints/sprint-01.md": "---\nsprint: 1\nestado: cerrado\n---\n# Sprint 1\n",
    "sprints/sprint-02.md": "---\nsprint: 2\nestado: abierto\n---\n# Sprint 2\n## Plan\n",
    "backlog.md": BACKLOG,
  });
  const out = r("sprints");
  assert.match(out, /sprint-01 cerrado · sprint-02 abierto/);
  assert.match(out, /Abierto: sprints\/sprint-02\.md → ciérralo/);
  assert.match(out, /Siguiente plan: sprints\/sprint-03\.md/);
  assert.match(out, /Backlog: 1 hecha · 1 sprint · 2 pendiente/);
  assert.match(r("report"), /Sprint abierto: sprints\/sprint-02\.md \(\/task-planner cerrar\)/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("sprints: un sprint con su sección de cierre cuenta como cerrado aunque falte el estado", () => {
  const { dir, r } = conSprints({ "sprints/sprint-01.md": "# Sprint 1\n## Plan\n## Cierre\n- hecho\n" });
  assert.match(r("sprints"), /sprint-01 cerrado/);
  assert.doesNotMatch(r("report"), /Sprint abierto/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("la plantilla pide la ficha de responsabilidades y los flujos críticos, en es y en en", () => {
  const es = render({ title: "X", language: "es" });
  assert.match(es, /<!-- section:architecture -->\n<!-- Ficha de responsabilidades: .*de qué estado es dueño/);
  assert.match(es, /<!-- section:failures -->\n<!-- Flujos críticos paso a paso: .*\(hecho, pendiente o desconocido\)/);
  const en = render({ title: "X", language: "en" });
  assert.match(en, /<!-- section:architecture -->\n<!-- Responsibility sheet: .*which state it owns/);
  assert.match(en, /<!-- section:failures -->\n<!-- Critical flows step by step: .*\(done, pending or unknown\)/);
  assert.match(es, /<!-- section:api-data-model -->\n<!-- .*Si hay varios dueños de reglas o datos, quién es dueño de qué/);
  assert.match(en, /<!-- section:api-data-model -->\n<!-- .*If there are several owners of rules or data, who owns what/);
});

test("en Pi, el cierre y el arranque usan /skill:", () => {
  const todas = SECTIONS.map((s) => s.id).filter((id) => id !== "ai-review");
  const completo = rellenar(render({ title: "X" }), todas);
  const pi = correr("hook", completo, {}, enPi).out;
  assert.match(pi, /\/skill:design-close/);
  assert.match(pi, /\/skill:start-project/);
  const cerrado = completo.replace("status: borrador", "status: cerrado\nversion: 1.0");
  assert.match(correr("report", cerrado, {}, enPi).out, /\/skill:start-project/);
});

// ---- cierre: un diseño no se queda en borrador ----
const { openItems, closeCheck, setFrontMatter, nextVersion } = require(HELPER);
const TODAS = SECTIONS.map((s) => s.id).filter((id) => id !== "ai-review");
const completo = () => rellenar(render({ title: "X" }), TODAS);
// Corre varias acciones sobre la misma carpeta y devuelve también el design.md resultante.
function sesion(design, files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "design-close-"));
  if (design !== null) fs.writeFileSync(path.join(dir, "design.md"), design);
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), c);
  const { PI_CODING_AGENT, ...base } = process.env;
  const run = (...args) => {
    const r = spawnSync("node", [HELPER, ...args], { input: "{}", encoding: "utf8", env: { ...base, CLAUDE_PROJECT_DIR: dir } });
    return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
  };
  return { dir, run, doc: () => fs.readFileSync(path.join(dir, "design.md"), "utf8") };
}

test("abiertos: supuestos, pendientes escritos y hallazgos sin decidir; lo tachado y lo aceptado no cuentan", () => {
  const txt = completo()
    .replace("- contenido de scale", "- 10k usuarios (supuesto)\n- 5 KB por objeto (supuesto aceptado)\n- ~~retención 1 año (supuesto)~~\n- región por validar\n- todo el tráfico entra por la API")
    .replace("<!-- section:ai-review -->", "<!-- section:ai-review -->\n### 2026-12-01 — pagos\n1. timeout → consultar · **estado: pendiente**\n2. caché fría → precalentar · **estado: aceptado**");
  const items = openItems(txt);
  assert.deepEqual(items.map((i) => i.kind).sort(), ["hallazgo", "pendiente", "supuesto"]);
  assert.ok(items.every((i) => i.line > 0));
});

test("close-check: bloquea con secciones vacías y con abiertos; sin bloqueos sale con 0", () => {
  const vacio = sesion(render({ title: "X" }));
  const r = vacio.run("close-check");
  assert.equal(r.code, 1);
  assert.match(r.out, /secciones sin contenido/);
  const abierto = sesion(completo().replace("- contenido de scale", "- 10k usuarios (supuesto)"));
  assert.match(abierto.run("close-check").out, /1 supuesto\(s\) sin confirmar/);
  const listo = sesion(completo());
  const ok = listo.run("close-check");
  assert.equal(ok.code, 0);
  assert.match(ok.out, /Nada impide cerrarlo/);
  assert.match(ok.out, /sin diagrama de arquitectura/, "avisa, sin bloquear");
});

test("close: no cierra con bloqueos; sin ellos pone status, versión y fecha", () => {
  const abierto = sesion(completo().replace("- contenido de scale", "- región TBD"));
  assert.equal(abierto.run("close").code, 1);
  assert.match(abierto.doc(), /^status: borrador$/m, "no tocó el documento");
  const s = sesion(completo());
  assert.equal(s.run("close").code, 0);
  assert.match(s.doc(), /^status: cerrado$/m);
  assert.match(s.doc(), /^version: 1\.0$/m);
  assert.match(s.doc(), /^closed: \d{4}-\d{2}-\d{2}$/m);
  assert.match(s.run("statusline").out, /cerrado v1\.0/);
});

test("reopen vuelve a borrador y el siguiente cierre sube la versión", () => {
  const s = sesion(completo());
  s.run("close");
  assert.match(s.run("reopen").out, /v1\.1/);
  assert.match(s.doc(), /^status: borrador$/m);
  assert.match(s.doc(), /^version: 1\.0$/m, "conserva la última versión cerrada");
  s.run("close");
  assert.match(s.doc(), /^version: 1\.1$/m);
  assert.equal(nextVersion(""), "1.0");
  assert.equal(nextVersion("2.9"), "2.10");
});

test("en inglés, el cierre escribe status: closed", () => {
  const s = sesion(rellenar(render({ title: "X", language: "en" }), TODAS));
  s.run("close");
  assert.match(s.doc(), /^status: closed$/m);
});

test("documentos cerrados a mano (vigente, aprobado) cuentan como cerrados", () => {
  assert.ok(parse(completo().replace("status: borrador", "status: vigente")).closed);
  assert.ok(!parse(completo()).closed);
});

test("guard: editar un design.md cerrado avisa que lo reabre, sin bloquear", () => {
  const cerrado = setFrontMatter(completo(), { status: "cerrado", version: "1.0" });
  const r = correr("guard", cerrado, (dir) => ({ tool_input: { file_path: path.join(dir, "design.md") } }));
  const d = JSON.parse(r.out);
  assert.equal(d.decision, undefined);
  assert.match(d.hookSpecificOutput.additionalContext, /reopen/);
});

test("statusline: con todo lleno y sin cerrar dice 'por cerrar'", () =>
  assert.match(correr("statusline", completo()).out, /7\/7 · por cerrar/));

// ---- documento preparado fuera del kit ----
test("sin design.md y con system.md, el hook propone /design-import", () => {
  const s = sesion(null, { "system.md": "# Mi sistema\n\nRequisitos: …" });
  assert.match(s.run("hook").out, /\/design-import system\.md/);
  assert.match(s.run("statusline").out, /system\.md por recibir/);
});
test("con la plantilla vacía y system.md, propone importarlo en vez de entrevistar de cero", () => {
  const s = sesion(render({ title: "X" }), { "system.md": "# Mi sistema" });
  assert.match(s.run("hook").out, /\/design-import system\.md/);
});
test("un design.md sin marcas es un documento externo: se recibe, no se repara", () => {
  const ajeno = "# Diseño de pagos\n\n## Contexto\nalgo\n";
  assert.ok(parse(ajeno).foreign);
  assert.match(correr("hook", ajeno).out, /\/design-import design\.md/);
  const r = correr("guard", ajeno, (dir) => ({ tool_input: { file_path: path.join(dir, "design.md") } }));
  assert.match(JSON.parse(r.out).reason, /perdió su estructura[\s\S]*design-import/, "tras una edición, lo normal es que se rompió; design-import es la alternativa");
  assert.match(correr("close-check", ajeno).out, /design-import/);
});

// ---- del diseño al código ----
test("start: exige el diseño cerrado (o --allow-draft) y arma el comando de dev-starter-kit con --design", () => {
  const borrador = sesion(completo());
  const r = borrador.run("start", "--dir", "../app", "--stack", "backend/nestjs", "--print");
  assert.equal(r.code, 1);
  assert.match(r.out, /\/design-close/);
  const ok = borrador.run("start", "--dir", "../app", "--stack", "backend/nestjs:apps/api,frontend/nextjs:apps/web", "--print", "--allow-draft", "--pi");
  assert.equal(ok.code, 0);
  assert.match(ok.out, /npx -y github:lacasoft\/dev-starter-kit#v\d+\.\d+\.\d+ --stack backend\/nestjs:apps\/api,frontend\/nextjs:apps\/web --design \S+design\.md --yes --pi/);
  assert.match(borrador.run("start", "--dir", "../app", "--stack", "nestjs", "--print", "--allow-draft").out, /formato inválido/);
  assert.match(borrador.run("start", "--dir", ".", "--stack", "backend/nestjs", "--print", "--allow-draft").out, /su propia carpeta/);
});

test("start: con DEV_STARTER_KIT local crea la carpeta, corre el instalador y anota el proyecto en el diseño", () => {
  const kit = fs.mkdtempSync(path.join(os.tmpdir(), "fake-kit-"));
  // Instalador falso: deja constancia de sus argumentos en la carpeta donde lo corren.
  fs.writeFileSync(path.join(kit, "install.js"), "require('fs').writeFileSync('args.json', JSON.stringify(process.argv.slice(2)))");
  const s = sesion(setFrontMatter(completo(), { status: "cerrado", version: "1.0" }));
  const { PI_CODING_AGENT, ...base } = process.env;
  const nombre = `codigo-${path.basename(kit)}`;
  const r = spawnSync("node", [HELPER, "start", "--dir", `../${nombre}`, "--stack", "backend/nestjs"], {
    encoding: "utf8",
    env: { ...base, CLAUDE_PROJECT_DIR: s.dir, DEV_STARTER_KIT: kit },
  });
  assert.equal(r.status, 0, r.stderr);
  const target = path.resolve(s.dir, "..", nombre);
  const args = JSON.parse(fs.readFileSync(path.join(target, "args.json"), "utf8"));
  assert.deepEqual(args.slice(0, 3), ["--stack", "backend/nestjs", "--design"]);
  assert.equal(args[3], path.join(s.dir, "design.md"));
  assert.ok(fs.existsSync(path.join(target, ".git")), "inicia el repo");
  assert.match(s.doc(), new RegExp(`^project: \\.\\./${nombre}$`, "m"));
  assert.match(r.stdout, /primera sesión importa el diseño/);
  for (const d of [target, kit, s.dir]) fs.rmSync(d, { recursive: true, force: true });
});

// ---- detección de abiertos: lo que el diseño de Anfitrión enseñó ----
test("abiertos: (propuesto) cuenta; aceptado o citado como código, no", () => {
  const txt = completo().replace("- contenido de decisions", "- precio por sucursal (propuesto)\n- cobro manual (propuesto; aceptado al cierre v1.0)\n- lo marcado `(propuesto)` o `(supuesto)` se revisa\n```text\n- ejemplo (supuesto)\n```");
  assert.deepEqual(openItems(txt).map((o) => o.kind), ["propuesto"]);
  assert.match(sesion(txt).run("close-check").out, /1 propuesta\(s\) sin aprobar/);
});

test("abiertos: un hallazgo cuyo estado dice 'pendiente' en cualquier parte sigue abierto", () => {
  const txt = completo().replace(
    "<!-- section:ai-review -->",
    "<!-- section:ai-review -->\n- **F25** salida sin ciclo · **estado: salida aceptada (D29); suscripción pendiente**\n- **F33** LLM · **estado: pago aceptado; medición y timeout pendientes**\n- **F07** plantillas · **estado: ~~pendiente~~ aceptado, aplicado**\n- **F01** RLS · **estado: aceptado, aplicado**"
  );
  assert.deepEqual(openItems(txt).map((o) => o.text.slice(4, 7)), ["F25", "F33"]);
});

test("abiertos: las viñetas de 'Preguntas abiertas' cuentan, salvo resueltas, aceptadas o el bloque aceptado", () => {
  const bloque = (extra = "") =>
    completo().replace(
      "<!-- section:ai-review -->",
      `<!-- section:ai-review -->\n### Preguntas abiertas / validaciones antes de aprobar\n${extra}- Segmento piloto y número de comercios.\n- ~~Precio~~ (resuelto, D28).\n- Opt-in entre sucursales (riesgo aceptado).\n\n### Fuentes\n- Repositorio de Anfitrión.`
    );
  assert.deepEqual(openItems(bloque()).map((o) => o.kind), ["pregunta"], "solo la primera; Fuentes ya no es parte del bloque");
  assert.deepEqual(openItems(bloque("**Al cierre:** lo que sigue abierto queda como riesgo aceptado.\n")), []);
  const en = completo().replace("- contenido de scale", "- x\n\n#### Open questions\n- Which region?\n- Payment provider (accepted risk).");
  assert.deepEqual(openItems(en).map((o) => o.text), ["- Which region?"]);
});
