#!/usr/bin/env node
/**
 * design-status.cjs — estado y estructura de design.md (zero-dep).
 *
 * Lo usan el instalador, los hooks de Claude Code, la extensión de Pi Agent (como módulo) y las skills.
 * Dentro de Pi (PI_CODING_AGENT=true), las sugerencias usan /skill:<nombre> y `pi --review`.
 *   node design-status.cjs                 informe legible: qué secciones están hechas y cuál sigue
 *   node design-status.cjs hook            SessionStart: el mismo estado, como contexto breve
 *   node design-status.cjs guard           PostToolUse: si una edición rompió la estructura, se lo dice a Claude
 *   node design-status.cjs statusline      línea de estado: "📐 3/8 · siguiente: …"
 *   node design-status.cjs lint            revisa los bloques Mermaid (tipo de diagrama, comillas y corchetes)
 *   node design-status.cjs sprints         sprints de /task-planner: cuál está abierto, cuál sigue y el estado del backlog
 *   node design-status.cjs init --title "…" --lang es|en   crea design.md si no existe
 *   node design-status.cjs close-check     qué falta para cerrar el documento (sale con 1 si algo lo impide)
 *   node design-status.cjs close [--version X.Y]   lo cierra: status cerrado, versión y fecha (solo sin bloqueos)
 *   node design-status.cjs reopen          lo vuelve a borrador para cambiarlo; el siguiente cierre sube la versión
 *   node design-status.cjs start --dir <carpeta> --stack <cat/stack>[:dir][,…] [--pi] [--allow-draft] [--print]
 *                                          crea el proyecto de código con dev-starter-kit, ya enlazado a este diseño
 *
 * Un documento preparado fuera del kit (system.md, o un design.md sin marcas) se recibe con la
 * skill design-import: este helper solo lo detecta y lo propone.
 *
 * Cada sección lleva una marca `<!-- section:<id> -->` bajo su título. Las marcas, no los
 * títulos, son el contrato: así el documento puede estar en español o en inglés y la persona
 * puede retocar un título sin romper nada.
 */
const fs = require("fs");
const path = require("path");

const ROOT = process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, "..", "..");
const DESIGN = path.join(ROOT, "design.md");
const BACKLOG = path.join(ROOT, "backlog.md");
const SPRINTS = path.join(ROOT, "sprints");

const SECTIONS = [
  {
    id: "requirements",
    es: "Requisitos",
    en: "Requirements",
    hint: {
      es: "Funcionales: qué hace el sistema y para quién (verbos). No funcionales, con número: latencia, disponibilidad, consistencia, durabilidad, seguridad.",
      en: "Functional: what the system does and for whom (verbs). Non-functional, with numbers: latency, availability, consistency, durability, security.",
    },
  },
  {
    id: "out-of-scope",
    es: "Fuera de alcance",
    en: "Out of scope",
    hint: {
      es: "Lo que esta versión no hará, y por qué. Evita que el diseño crezca sin control.",
      en: "What this version will not do, and why. Keeps the design from growing unchecked.",
    },
  },
  {
    id: "scale",
    es: "Escala y supuestos",
    en: "Scale and assumptions",
    hint: {
      es: "Usuarios activos, lecturas vs escrituras, tamaños, retención y picos. Estimaciones con la aritmética a la vista (/estimate) y supuestos marcados.",
      en: "Active users, reads vs writes, sizes, retention and peaks. Estimates with the arithmetic shown (/estimate) and assumptions marked.",
    },
  },
  {
    id: "api-data-model",
    es: "API y modelo de datos",
    en: "API and data model",
    hint: {
      es: "Endpoints o eventos de los casos de uso principales (idempotencia, paginación) y entidades con su clave de acceso. Si hay varios dueños de reglas o datos, quién es dueño de qué.",
      en: "Endpoints or events for the main use cases (idempotency, pagination) and entities with their access key. If there are several owners of rules or data, who owns what.",
    },
  },
  {
    id: "architecture",
    es: "Arquitectura inicial",
    en: "Initial architecture",
    hint: {
      es: "Ficha de responsabilidades: por componente, de qué es responsable, qué le queda fuera, de qué estado es dueño y cómo se ejecuta. Y el recorrido de una petición de punta a punta, síncrono y asíncrono.",
      en: "Responsibility sheet: for each component, what it is responsible for, what is outside its scope, which state it owns and how it runs. And the end-to-end path of a request, sync and async.",
    },
  },
  {
    id: "decisions",
    es: "Decisiones clave y tradeoffs",
    en: "Key decisions and tradeoffs",
    hint: {
      es: "Cada decisión con la alternativa descartada, lo que se gana y lo que se paga, y el requisito que la motiva.",
      en: "Each decision with the rejected alternative, what you gain and what you pay, and the requirement behind it.",
    },
  },
  {
    id: "failures",
    es: "Escenarios de falla",
    en: "Failure scenarios",
    hint: {
      es: "Flujos críticos paso a paso: qué falla, cómo se detecta, qué efecto queda (hecho, pendiente o desconocido), quién recupera y con qué evidencia se cierra. Y qué pasa si cae cada dependencia, ante picos, duplicados o particiones.",
      en: "Critical flows step by step: what fails, how it is detected, what effect remains (done, pending or unknown), who recovers and what evidence closes it. And what happens when each dependency fails, under spikes, duplicates or partitions.",
    },
  },
  {
    id: "ai-review",
    es: "Revisión con IA",
    en: "AI review",
    hint: {
      es: "Registro de las revisiones de /design-review: fecha, foco, hallazgos y qué decidiste con cada uno.",
      en: "Log of /design-review sessions: date, focus, findings and what you decided on each.",
    },
  },
];
const PENDING = { es: "_⏳ Pendiente_", en: "_⏳ Pending_" };
// Ciclo de vida: borrador → cerrado (con versión) → reabierto como borrador → cerrado con la versión
// siguiente. Documentos que ya marcaban su cierre a mano ("vigente", "aprobado") cuentan como cerrados.
const STATUS = { draft: { es: "borrador", en: "draft" }, closed: { es: "cerrado", en: "closed" } };
const CLOSED_RE = /^(cerrado|closed|vigente|aprobado|approved|final)$/i;
// Documentos preparados fuera del kit que /design-import sabe recibir.
const SOURCES = ["system.md", "SYSTEM.md", "system-design.md", "design-doc.md"];
// dev-starter-kit desde la versión que entiende --design. DEV_STARTER_KIT=<carpeta> usa una copia local.
const DEV_KIT = "github:lacasoft/dev-starter-kit#v3.9.0";
// Las tres que hacen falta para que una revisión no sea especulación.
const REVIEW_PREREQS = ["requirements", "scale", "architecture"];
const MERMAID_TYPES = /^(flowchart|graph|sequenceDiagram|erDiagram|classDiagram|stateDiagram(-v2)?|C4Context|C4Container|gantt|journey|mindmap|timeline|block-beta|architecture-beta)\b/;

function frontMatter(txt) {
  const m = txt.match(/^---\n([\s\S]*?)\n---/);
  const fm = {};
  if (m) for (const l of m[1].split("\n")) {
    const kv = l.match(/^(\w+):\s*"?(.*?)"?\s*$/);
    if (kv) fm[kv[1]] = kv[2];
  }
  return fm;
}

function parse(txt) {
  const fm = frontMatter(txt);
  const language = fm.language === "en" ? "en" : "es";
  const lines = txt.split("\n");
  const errors = [];
  if (!["es", "en"].includes(fm.language)) errors.push('el front matter no declara `language: es` o `language: en`');
  const positions = SECTIONS.map((s) => {
    const idx = lines.reduce((acc, l, i) => (l.trim() === `<!-- section:${s.id} -->` ? [...acc, i] : acc), []);
    if (idx.length === 0) errors.push(`falta la marca <!-- section:${s.id} --> (${s[language]})`);
    if (idx.length > 1) errors.push(`la marca <!-- section:${s.id} --> aparece ${idx.length} veces`);
    return idx[0];
  });
  const found = positions.filter((p) => p !== undefined);
  if (found.some((p, i) => i > 0 && p < found[i - 1])) errors.push("las secciones no están en el orden de la plantilla");

  const sections = SECTIONS.map((s, i) => {
    const start = positions[i];
    if (start === undefined) return { id: s.id, label: s[language], done: false, missing: true };
    let end = lines.length;
    for (let j = start + 1; j < lines.length; j++) {
      if (/^## /.test(lines[j]) || /^<!-- section:/.test(lines[j].trim())) {
        end = j;
        break;
      }
    }
    const body = lines.slice(start + 1, end).join("\n").replace(/<!--[\s\S]*?-->/g, "");
    const content = body
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !/^_?⏳/.test(l));
    const diagrams = [...lines.slice(start + 1, end).join("\n").matchAll(/<!-- diagram:([\w-]+) -->/g)].map((m) => m[1]);
    return { id: s.id, label: s[language], done: content.length > 0, diagrams };
  });
  const done = (id) => sections.find((s) => s.id === id)?.done;
  const next = sections.find((s) => !s.done && s.id !== "ai-review");
  return {
    title: fm.title || "",
    language,
    sections,
    errors,
    next: next || null,
    readyForReview: REVIEW_PREREQS.every(done),
    hasDiagram: sections.some((s) => s.diagrams && s.diagrams.length),
    status: fm.status || "",
    closed: CLOSED_RE.test(fm.status || ""),
    version: fm.version || "",
    closedOn: fm.closed || "",
    updated: fm.updated || "",
    // Sin ninguna marca: no es un documento del kit, sino uno preparado fuera (se recibe con /design-import).
    foreign: positions.every((p) => p === undefined),
  };
}

// ---------- cierre ----------
// Lo que sigue abierto en el texto:
//  - supuestos sin confirmar "(supuesto)" y propuestas sin aprobar "(propuesto)";
//  - pendientes escritos ("por validar", "por definir", "TBD");
//  - en *AI review*, hallazgos cuyo estado dice "pendiente" en cualquier parte ("suscripción pendiente");
//  - viñetas de un bloque "Preguntas abiertas" / "Open questions", salvo las resueltas o aceptadas, o
//    que el bloque declare que lo restante queda como riesgo aceptado.
// No cuentan lo tachado (~~…~~), los comentarios, el código (`…` y bloques ```) ni lo ya aceptado:
// "(supuesto aceptado)", "(riesgo aceptado)", "(propuesto; aceptado…)".
const OPEN = [
  ["supuesto", /\((?:supuesto|assumption)\)/i],
  ["propuesto", /\((?:propuesto|propuesta|proposed)\)/i],
  ["pendiente", /\b(?:(?:pendiente\s+de|por)\s+(?:validar|confirmar|definir|decidir)|to\s+be\s+(?:validated|confirmed|defined|decided))\b/i],
  // Sin /i: "todo" en español no es un pendiente.
  ["pendiente", /\b(?:TBD|TODO)\b/],
];
// El estado de un hallazgo: desde "estado:" (o "status:") hasta el final de la línea.
const FINDING_STATUS = /\b(?:estado|status)\b\**\s*:([\s\S]*)$/i;
const STILL_OPEN = /\b(?:pendientes?|pending)\b/i;
const QUESTIONS_HEADING = /^(#{2,6})\s+.*\b(?:preguntas abiertas|open questions)\b/i;
const ACCEPTED = /\b(?:riesgo aceptado|riesgos aceptados|aceptad[ao]s? como riesgo|accepted (?:as )?risks?|resuelt[ao]s?|resolved)\b/i;

function openItems(txt) {
  const items = [];
  // Comentarios fuera, conservando los saltos de línea para que los números de línea sigan valiendo.
  const clean = txt.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ""));
  const lines = clean.split("\n");
  const originals = txt.split("\n");
  let inFm = lines[0] === "---";
  let inCode = false;
  let section = "";
  let questions = null; // { level, accepted } mientras se está dentro de un bloque de preguntas abiertas
  const push = (i, kind, line) => items.push({ line: i + 1, kind, text: line.trim() });
  lines.forEach((raw, i) => {
    if (i > 0 && inFm && raw === "---") return void (inFm = false);
    if (inFm) return;
    if (/^\s*```/.test(raw)) return void (inCode = !inCode);
    if (inCode) return;
    const marker = (originals[i] || "").trim().match(/^<!-- section:([\w-]+) -->$/);
    if (marker) {
      section = marker[1];
      questions = null;
    }
    const heading = raw.match(/^(#{1,6})\s/);
    if (heading) {
      if (questions && heading[1].length <= questions.level) questions = null;
      const q = raw.match(QUESTIONS_HEADING);
      if (q) questions = { level: q[1].length, accepted: false };
      return;
    }
    const line = raw.replace(/~~[\s\S]*?~~/g, "").replace(/`[^`\n]*`/g, "");
    const t = line.trim();
    if (!t || /^_?⏳/.test(t)) return;
    const bullet = /^(?:[-*+]|\d+\.)\s/.test(t);

    if (questions) {
      if (!bullet) {
        // "Al cierre: lo que sigue abierto queda como riesgo aceptado" cierra el bloque entero.
        if (ACCEPTED.test(t)) questions.accepted = true;
        return;
      }
      if (!questions.accepted && !ACCEPTED.test(t)) push(i, "pregunta", line);
      return;
    }
    if (section === "ai-review") {
      const st = t.match(FINDING_STATUS);
      if (st) {
        if (STILL_OPEN.test(st[1])) push(i, "hallazgo", line);
        return;
      }
    }
    for (const [kind, re] of OPEN) {
      if (re.test(line)) {
        push(i, kind, line);
        break;
      }
    }
  });
  return items;
}

/** Qué impide cerrar el documento (blockers) y qué conviene antes (warnings). */
function closeCheck(st, txt) {
  const blockers = [];
  const warnings = [];
  if (st.foreign) return { blockers: ["design.md no tiene el formato del kit: recíbelo primero con /design-import"], warnings, open: [] };
  if (st.errors.length) blockers.push(`estructura: ${st.errors.join("; ")}`);
  const pendientes = st.sections.filter((s) => !s.done && s.id !== "ai-review");
  if (pendientes.length) blockers.push(`secciones sin contenido: ${pendientes.map((s) => s.label).join(", ")}`);
  const open = openItems(txt);
  const by = (k) => open.filter((o) => o.kind === k).length;
  if (by("supuesto")) blockers.push(`${by("supuesto")} supuesto(s) sin confirmar: confírmalos, o márcalos "(supuesto aceptado)" si la persona los acepta como riesgo`);
  if (by("propuesto")) blockers.push(`${by("propuesto")} propuesta(s) sin aprobar "(propuesto)": la persona las aprueba (se quita la marca) o las cambia`);
  if (by("pregunta")) blockers.push(`${by("pregunta")} pregunta(s) abierta(s): resuélvelas, llévalas a Fuera de alcance o acéptalas como riesgo ("(riesgo aceptado)", o una línea en el bloque que lo diga)`);
  if (by("pendiente")) blockers.push(`${by("pendiente")} pendiente(s) escritos (por validar, por definir, TBD…): resuélvelos, llévalos a Fuera de alcance o conviértelos en supuesto aceptado`);
  if (by("hallazgo")) blockers.push(`${by("hallazgo")} hallazgo(s) de revisión sin decidir: cada uno queda aceptado (y llevado al diseño) o descartado`);
  const mermaid = lintMermaid(txt);
  if (mermaid.problems.length) blockers.push(`diagramas: ${mermaid.problems.join("; ")}`);
  const arch = st.sections.find((s) => s.id === "architecture");
  if (!arch || !arch.diagrams || !arch.diagrams.length) warnings.push("sin diagrama de arquitectura (/design-diagram architecture)");
  if (!st.sections.find((s) => s.id === "ai-review")?.done) warnings.push("ninguna revisión registrada: una /design-review antes de cerrar suele encontrar lo que la entrevista no vio");
  return { blockers, warnings, open };
}

// Versión corta de los bloqueos, para el aviso de inicio de sesión.
function resumenAbiertos(c) {
  const n = (k) => c.open.filter((o) => o.kind === k).length;
  const partes = [
    n("supuesto") && `${n("supuesto")} supuestos`,
    n("propuesto") && `${n("propuesto")} propuestas sin aprobar`,
    n("pendiente") && `${n("pendiente")} pendientes`,
    n("pregunta") && `${n("pregunta")} preguntas abiertas`,
    n("hallazgo") && `${n("hallazgo")} hallazgos sin decidir`,
  ].filter(Boolean);
  return partes.length ? partes.join(", ") : c.blockers.join(" · ");
}

function closeReport(st, txt, { pi } = {}) {
  const x = syntax(pi);
  if (!st) return T.es.none;
  const c = closeCheck(st, txt);
  const lines = [`📐 ${st.title || "design.md"} — ${st.closed ? `cerrado${ver(st)}${st.closedOn ? ` (${st.closedOn})` : ""}` : `estado: ${st.status || "sin estado"}`}`];
  if (!c.blockers.length) lines.push("✅ Nada impide cerrarlo.");
  else c.blockers.forEach((b) => lines.push(`❌ ${b}`));
  c.warnings.forEach((w) => lines.push(`⚠️ ${w}`));
  if (c.open.length) {
    lines.push("", "Abiertos (línea · tipo · texto):");
    for (const o of c.open.slice(0, 40)) lines.push(`  L${o.line} · ${o.kind} · ${o.text.length > 140 ? o.text.slice(0, 137) + "…" : o.text}`);
    if (c.open.length > 40) lines.push(`  … y ${c.open.length - 40} más`);
  }
  if (!c.blockers.length && !st.closed) lines.push("", `Para cerrarlo: ${x.skill("design-close")} (o node .claude/helpers/design-status.cjs close).`);
  return lines.join("\n");
}

/** Reescribe (o añade) claves del front matter sin tocar el resto del documento. */
function setFrontMatter(txt, updates) {
  const m = txt.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return txt;
  let fm = m[1].split("\n");
  for (const [k, v] of Object.entries(updates)) {
    const i = fm.findIndex((l) => new RegExp(`^${k}:`).test(l));
    if (v === null) {
      if (i > -1) fm.splice(i, 1);
    } else if (i > -1) fm[i] = `${k}: ${v}`;
    else fm.push(`${k}: ${v}`);
  }
  return txt.replace(m[0], `---\n${fm.join("\n")}\n---`);
}

const ver = (st) => (st.version ? ` v${st.version}` : "");

// 1.0 la primera vez; después, la menor siguiente (1.0 → 1.1).
function nextVersion(prev) {
  const m = String(prev || "").match(/^(\d+)\.(\d+)/);
  return m ? `${m[1]}.${Number(m[2]) + 1}` : "1.0";
}

/** Documento preparado fuera del kit, en la raíz, que /design-import puede recibir. */
function findSource(dir = ROOT) {
  return SOURCES.find((f) => fs.existsSync(path.join(dir, f))) || null;
}

function load() {
  try {
    return parse(fs.readFileSync(DESIGN, "utf8"));
  } catch (_) {
    return null;
  }
}

function render({ title, language = "es", date = new Date().toISOString().slice(0, 10) }) {
  const lang = language === "en" ? "en" : "es";
  const intro = {
    es: "Documento vivo: lo construyes respondiendo las preguntas de /design. Las marcas section:… las usan las skills del kit: no las borres; los títulos sí se pueden retocar.",
    en: "Living document: you build it by answering /design's questions. The section:… markers are used by the kit's skills: keep them; headings can be edited.",
  }[lang];
  const parts = [
    "---",
    `title: "${String(title).replace(/"/g, "'")}"`,
    `language: ${lang}`,
    `status: ${lang === "es" ? "borrador" : "draft"}`,
    `updated: ${date}`,
    "---",
    "",
    `# ${title} — System Design`,
    "",
    `<!-- ${intro} -->`,
    "",
  ];
  for (const s of SECTIONS) parts.push(`## ${s[lang]}`, `<!-- section:${s.id} -->`, `<!-- ${s.hint[lang]} -->`, PENDING[lang], "");
  return parts.join("\n");
}

// Revisión barata de sintaxis: no sustituye a un renderizador, pero atrapa lo que más rompe un
// diagrama generado (tipo desconocido, comillas o corchetes sin cerrar).
function lintMermaid(txt) {
  const problems = [];
  const blocks = [...txt.matchAll(/```mermaid\n([\s\S]*?)```/g)];
  blocks.forEach((b, n) => {
    const body = b[1];
    const first = body.split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("%%"));
    if (!first || !MERMAID_TYPES.test(first)) problems.push(`bloque ${n + 1}: tipo de diagrama no reconocido (${first || "vacío"})`);
    body.split("\n").forEach((l, i) => {
      const sinComentario = l.replace(/%%.*$/, "");
      if ((sinComentario.match(/"/g) || []).length % 2) problems.push(`bloque ${n + 1}, línea ${i + 1}: comillas sin cerrar`);
    });
    for (const [a, c] of [["[", "]"], ["(", ")"], ["{", "}"]]) {
      const sinTexto = body.replace(/"[^"\n]*"/g, "");
      const abre = sinTexto.split(a).length - 1;
      const cierra = sinTexto.split(c).length - 1;
      if (abre !== cierra) problems.push(`bloque ${n + 1}: ${a}${c} desbalanceados (${abre} vs ${cierra})`);
    }
  });
  return { blocks: blocks.length, problems };
}

function readStdin() {
  try {
    const raw = fs.readFileSync(0, "utf8");
    return raw.trim() ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

const T = {
  es: { none: "No hay design.md.", next: "Siguiente", review: "Listo para revisión", diagram: "Sin diagrama todavía", complete: "Diseño completo" },
  en: { none: "No design.md yet.", next: "Next", review: "Ready for review", diagram: "No diagram yet", complete: "Design complete" },
};
// Con todas las secciones llenas, el documento no termina como borrador: se cierra con /design-close
// (supuestos, pendientes y hallazgos resueltos) y, cerrado, /start-project crea el proyecto de código
// con dev-starter-kit ya enlazado al diseño: su primera sesión importa design.md sola.
const handoff = (x) => `${x.skill("start-project")} crea el proyecto de código con dev-starter-kit y lo deja enlazado a este diseño`;

// Las sugerencias usan la sintaxis del agente: en Pi las skills son /skill:<nombre> y el modo de
// solo lectura es `pi --review`. Pi marca a sus procesos hijos con PI_CODING_AGENT=true.
const enPi = () => process.env.PI_CODING_AGENT === "true";
function syntax(pi = enPi()) {
  return {
    pi,
    skill: (name) => (pi ? `/skill:${name}` : `/${name}`),
    review: pi ? "pi --review" : "claude --permission-mode plan",
  };
}

/** Estado breve para el inicio de sesión (hook SessionStart en Claude; contexto en Pi). */
function hookMessage(st, { pi } = {}) {
  const x = syntax(pi);
  const source = findSource();
  if (!st) {
    if (source) return `📐 ${T.es.none} Hay un documento preparado, ${source}: propón recibirlo con ${x.skill("design-import")} ${source} (lo convierte a design.md, sin perder nada, y lo revisa contra los criterios del kit).`;
    return `📐 ${T.es.none} Propón empezar con ${x.skill("design")} (o: node .claude/helpers/design-status.cjs init --title "…" --lang es|en).`;
  }
  if (st.foreign) return `📐 design.md no tiene el formato del kit (ninguna marca de sección): parece un documento preparado fuera. Propón recibirlo con ${x.skill("design-import")} design.md antes de cualquier otra skill.`;
  const t = T[st.language];
  const hechas = st.sections.filter((s) => s.done && s.id !== "ai-review");
  const lines = [`📐 design.md (${st.language}) — ${hechas.length}/${SECTIONS.length - 1}: ${hechas.map((s) => s.label).join(", ") || "—"}.`];
  if (!hechas.length && source) lines.push(`Hay un documento preparado, ${source}: en vez de empezar la entrevista de cero, propón ${x.skill("design-import")} ${source}.`);
  if (st.errors.length) lines.push(`⚠️ Estructura: ${st.errors.join("; ")}.`);
  if (st.closed) {
    lines.push(`🔒 Cerrado${ver(st)}${st.closedOn ? ` el ${st.closedOn}` : ""}. Un cambio lo reabre (node .claude/helpers/design-status.cjs reopen) y se vuelve a cerrar con ${x.skill("design-close")}.`);
    lines.push(`Para pasar al código: ${handoff(x)}.`);
    return lines.join("\n");
  }
  if (st.next) lines.push(`${t.next}: ${st.next.label} → ${x.skill("design")} ${st.next.id}`);
  if (st.readyForReview) {
    if (!st.hasDiagram) lines.push(`${t.diagram}: ${x.skill("design-diagram")} architecture`);
    lines.push(`${t.review}: en otra terminal, ${x.review}, y ahí ${x.skill("design-review")} <foco>.`);
  }
  if (!st.next) {
    let txt = "";
    try {
      txt = fs.readFileSync(DESIGN, "utf8");
    } catch (_) {}
    const c = closeCheck(st, txt);
    lines.push(
      `${t.complete}, pero sigue en ${st.status || "borrador"}: un diseño no se queda en borrador. Guía a la persona a cerrarlo con ${x.skill("design-close")}` +
        (c.blockers.length ? ` (abiertos: ${resumenAbiertos(c)}; detalle con close-check).` : " (no hay nada que lo impida).") +
        ` Cerrado, ${handoff(x)}.`
    );
  }
  return lines.join("\n");
}

/** Informe legible: qué secciones están hechas y cuál sigue. */
function report(st, { pi } = {}) {
  const x = syntax(pi);
  const source = findSource();
  if (!st) return `${T.es.none} ${source ? `Recibe ${source} con ${x.skill("design-import")} ${source}, o créalo` : "Créalo"} con: node .claude/helpers/design-status.cjs init --title "…" --lang es|en`;
  if (st.foreign) return `design.md no tiene el formato del kit (ninguna marca de sección). Recíbelo con ${x.skill("design-import")} design.md.`;
  const lines = [`📐 ${st.title || "design.md"} (${st.language}) — ${st.closed ? `cerrado${ver(st)}` : st.status || "sin estado"}`];
  for (const s of st.sections) lines.push(`  ${s.done ? "✅" : "⏳"} ${s.label}${s.diagrams && s.diagrams.length ? `  [diagramas: ${s.diagrams.join(", ")}]` : ""}`);
  if (st.errors.length) lines.push(`\n⚠️ Estructura: ${st.errors.join("; ")}`);
  if (st.next) lines.push(`\n${T[st.language].next}: ${st.next.label} (${x.skill("design")} ${st.next.id})`);
  if (st.readyForReview && !st.closed) lines.push(`${T[st.language].review}: ${x.review} → ${x.skill("design-review")} <foco>`);
  if (!st.next && !st.closed) lines.push(`${T[st.language].complete}: ciérralo con ${x.skill("design-close")} (lo que falta: node .claude/helpers/design-status.cjs close-check).`);
  if (st.closed) lines.push(`Para pasar al código: ${handoff(x)}.`);
  const sp = sprints();
  if (sp.open.length) lines.push(`Sprint abierto: ${sp.open.map((o) => o.file).join(", ")} (${x.skill("task-planner")} cerrar)`);
  return lines.join("\n");
}

// ---------- sprints de /task-planner ----------
// Cada sprint vive en sprints/sprint-NN.md y se da por cerrado con `estado: cerrado` (o closed) en su
// front matter o con su sección "## Cierre" / "## Close". El número siguiente lo da este helper,
// no el modelo: así un plan nuevo nunca pisa uno anterior.
function sprints() {
  let files = [];
  try {
    files = fs.readdirSync(SPRINTS).filter((f) => /^sprint-\d+\.md$/.test(f));
  } catch (_) {}
  const list = files
    .map((f) => {
      const txt = fs.readFileSync(path.join(SPRINTS, f), "utf8");
      const estado = (txt.match(/^(?:estado|status):\s*(\S+)/m) || [])[1] || "";
      const closed = /^(cerrado|closed)$/i.test(estado) || /^## (Cierre|Close)\b/m.test(txt);
      return { n: Number(f.match(/\d+/)[0]), file: `sprints/${f}`, closed };
    })
    .sort((a, b) => a.n - b.n);
  const next = (list.length ? list[list.length - 1].n : 0) + 1;
  // Estados del backlog: la columna "Estado" (o "Status") de la tabla de historias de backlog.md.
  let backlog = null;
  try {
    const rows = fs.readFileSync(BACKLOG, "utf8").split("\n").filter((l) => /^\|/.test(l));
    const header = rows.find((l) => /\|\s*(Estado|Status)\s*\|/i.test(l));
    if (header) {
      const col = header.split("|").findIndex((c) => /^\s*(Estado|Status)\s*$/i.test(c));
      backlog = {};
      for (const r of rows.filter((l) => /^\|\s*H-\d+/.test(l))) {
        const v = (r.split("|")[col] || "").trim().toLowerCase().replace(/[`*_]/g, "").split(/[\s·(]/)[0] || "?";
        backlog[v] = (backlog[v] || 0) + 1;
      }
    }
  } catch (_) {}
  return { list, open: list.filter((x) => !x.closed), next: `sprints/sprint-${String(next).padStart(2, "0")}.md`, backlog };
}

function sprintsReport(sp = sprints()) {
  const lines = [];
  if (!sp.list.length) lines.push("Sin sprints todavía.");
  else lines.push(`Sprints: ${sp.list.map((x) => `${path.basename(x.file, ".md")} ${x.closed ? "cerrado" : "abierto"}`).join(" · ")}`);
  if (sp.open.length) lines.push(`Abierto: ${sp.open.map((x) => x.file).join(", ")} → ciérralo (resultados y retrospectiva) antes de planificar el siguiente.`);
  lines.push(`Siguiente plan: ${sp.next}`);
  if (sp.backlog) lines.push(`Backlog: ${Object.entries(sp.backlog).map(([k, v]) => `${v} ${k}`).join(" · ") || "sin historias"}`);
  else if (fs.existsSync(BACKLOG)) lines.push("Backlog: backlog.md no tiene la tabla de historias con columna Estado.");
  return lines.join("\n");
}

/** Si design.md perdió su estructura, el motivo para que el agente lo corrija; si no, null. */
function guardReason() {
  const st = load();
  if (!st || !st.errors.length) return null;
  // Sin ninguna marca tras una edición del agente, lo normal es que la edición las borró. Si en
  // cambio es un documento preparado fuera del kit, se recibe con design-import.
  const extra = st.foreign ? " Si no es una edición rota sino un documento preparado fuera del kit, no lo repares: recíbelo con la skill design-import, que guarda el original y lo convierte." : "";
  return `design.md perdió su estructura: ${st.errors.join("; ")}. Restaura las marcas <!-- section:… --> (una por sección, en orden) sin tocar el contenido de la persona.${extra}`;
}

/** Si se editó un design.md cerrado, el recordatorio de que el cambio lo reabre; si no, null. */
function closedNotice({ pi } = {}) {
  const st = load();
  if (!st || !st.closed) return null;
  return `design.md está cerrado${ver(st)}: este cambio lo reabre. Si la persona lo pidió, corre node .claude/helpers/design-status.cjs reopen (vuelve a borrador) y, al terminar los cambios, ciérralo de nuevo con ${syntax(pi).skill("design-close")}: la versión sube y el proyecto de código sabe que tiene que reimportar. Si no lo pidió, deshaz el cambio.`;
}

// ---------- del diseño al código ----------
// Crea (o reutiliza) la carpeta del proyecto e instala dev-starter-kit con --design: el kit de código
// guarda la ruta del diseño, le da acceso de lectura sin --add-dir y su primera sesión lo importa.
function startProject({ dir, stack, pi, allowDraft, print }) {
  const st = load();
  if (!st || st.foreign) return { ok: false, msg: "No hay un design.md del kit que llevar al código." };
  if (!dir || !stack) return { ok: false, msg: "Faltan --dir <carpeta> y --stack <cat/stack>[:dir][,…]." };
  if (!/^[a-z]+\/[\w-]+(?::[^,\s]+)?(?:,[a-z]+\/[\w-]+(?::[^,\s]+)?)*$/.test(stack)) return { ok: false, msg: `--stack con formato inválido: "${stack}" (ej. backend/nestjs o backend/nestjs:apps/api,frontend/nextjs:apps/web).` };
  if (!st.closed && !allowDraft) {
    return { ok: false, msg: `El diseño sigue en ${st.status || "borrador"}: ciérralo primero con /design-close. Si la persona decide arrancar igual, repite con --allow-draft (el proyecto de código lo anotará como diseño en borrador).` };
  }
  const target = path.resolve(ROOT, dir);
  if (target === ROOT) return { ok: false, msg: "El proyecto de código va en su propia carpeta, no en la del diseño." };
  const local = process.env.DEV_STARTER_KIT;
  const kitArgs = ["--stack", stack, "--design", DESIGN, "--yes", ...(pi ? ["--pi"] : [])];
  const [cmd, args] = local ? ["node", [path.join(path.resolve(local), "install.js"), ...kitArgs]] : ["npx", ["-y", DEV_KIT, ...kitArgs]];
  const shown = `cd ${JSON.stringify(target)} && ${[cmd, ...args].map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a)).join(" ")}`;
  if (print) return { ok: true, msg: shown };
  const { spawnSync } = require("child_process");
  fs.mkdirSync(target, { recursive: true });
  if (!fs.existsSync(path.join(target, ".git"))) spawnSync("git", ["init", "-q"], { cwd: target, stdio: "inherit" });
  const r = spawnSync(cmd, args, { cwd: target, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) return { ok: false, msg: `El instalador de dev-starter-kit terminó con error (${r.status ?? r.error}). Comando: ${shown}` };
  // El diseño recuerda dónde está su código (relativo, para que sobreviva a moverlos juntos).
  const txt = fs.readFileSync(DESIGN, "utf8");
  fs.writeFileSync(DESIGN, setFrontMatter(txt, { project: path.relative(ROOT, target) || "." }));
  return { ok: true, msg: `Proyecto listo en ${target}. Abre ahí Claude Code (cd ${JSON.stringify(target)} && claude${pi ? ", o pi" : ""}): la primera sesión importa el diseño con /project-context sin pasos intermedios.` };
}

function main() {
  const action = process.argv[2] || "report";
  const arg = (name) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? process.argv[i + 1] : undefined;
  };

  if (action === "init") {
    if (fs.existsSync(DESIGN)) {
      console.log("design.md ya existe: no se toca.");
      return;
    }
    fs.writeFileSync(DESIGN, render({ title: arg("title") || path.basename(ROOT), language: arg("lang") }));
    console.log(`design.md creado (${arg("lang") === "en" ? "en" : "es"}).`);
    return;
  }

  if (action === "guard") {
    // Solo interesa una edición de design.md. PostToolUse no puede deshacerla, pero con
    // decision:"block" el motivo le llega a Claude, que la corrige en el siguiente paso.
    const file = (readStdin().tool_input || {}).file_path || "";
    if (path.resolve(ROOT, file) !== DESIGN) return;
    const reason = guardReason();
    if (reason) return void process.stdout.write(JSON.stringify({ decision: "block", reason }));
    const notice = closedNotice();
    if (notice) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: notice } }));
    return;
  }

  if (action === "start") {
    const r = startProject({ dir: arg("dir"), stack: arg("stack"), pi: process.argv.includes("--pi"), allowDraft: process.argv.includes("--allow-draft"), print: process.argv.includes("--print") });
    (r.ok ? console.log : console.error)(r.msg);
    if (!r.ok) process.exitCode = 1;
    return;
  }

  const st = load();
  if (action === "statusline") {
    readStdin();
    if (!st) return process.stdout.write(findSource() ? `📐 ${findSource()} por recibir` : "📐 sin design.md");
    if (st.foreign) return process.stdout.write("📐 design.md sin formato del kit");
    if (st.closed) return process.stdout.write(`📐 cerrado${ver(st)}`);
    const hechas = st.sections.filter((s) => s.done && s.id !== "ai-review").length;
    process.stdout.write(`📐 ${hechas}/${SECTIONS.length - 1}${st.next ? ` · ${T[st.language].next.toLowerCase()}: ${st.next.label}` : " · por cerrar"}`);
    return;
  }

  if (action === "close-check" || action === "close" || action === "reopen") {
    if (!st) return void console.log(T.es.none);
    const txt = fs.readFileSync(DESIGN, "utf8");
    const today = new Date().toISOString().slice(0, 10);
    if (action === "close-check") {
      console.log(closeReport(st, txt));
      if (closeCheck(st, txt).blockers.length) process.exitCode = 1;
      return;
    }
    if (action === "reopen") {
      if (!st.closed) return void console.log(`design.md ya está en ${st.status || "borrador"}: no hay nada que reabrir.`);
      fs.writeFileSync(DESIGN, setFrontMatter(txt, { status: STATUS.draft[st.language], updated: today }));
      console.log(`design.md reabierto (último cierre:${ver(st) || " sin versión"}). Al terminar los cambios, ciérralo otra vez: será la v${nextVersion(st.version)}.`);
      return;
    }
    if (st.closed) return void console.log(`design.md ya está cerrado${ver(st)}. Para cambiarlo: reopen.`);
    const c = closeCheck(st, txt);
    if (c.blockers.length) {
      console.log(closeReport(st, txt));
      process.exitCode = 1;
      return;
    }
    const version = arg("version") || nextVersion(st.version);
    fs.writeFileSync(DESIGN, setFrontMatter(txt, { status: STATUS.closed[st.language], version, closed: today, updated: today }));
    console.log(`🔒 design.md cerrado: v${version} (${today}).${c.warnings.length ? ` Avisos: ${c.warnings.join("; ")}.` : ""}`);
    return;
  }

  if (action === "lint") {
    if (!st) return console.log(T.es.none);
    const r = lintMermaid(fs.readFileSync(DESIGN, "utf8"));
    if (!r.problems.length) console.log(`✓ ${r.blocks} diagrama(s) Mermaid sin problemas de sintaxis evidentes.`);
    else {
      r.problems.forEach((p) => console.log(`✗ ${p}`));
      process.exitCode = 1;
    }
    return;
  }

  if (action === "sprints") {
    console.log(sprintsReport());
    return;
  }

  if (action === "hook") {
    if (readStdin().source === "compact") return; // ya está en el contexto resumido
    console.log(hookMessage(st));
    return;
  }

  console.log(report(st));
}

if (require.main === module) main();

module.exports = { SECTIONS, SOURCES, PENDING, STATUS, DESIGN, DEV_KIT, parse, render, lintMermaid, load, hookMessage, report, guardReason, closedNotice, sprints, sprintsReport, openItems, closeCheck, closeReport, setFrontMatter, nextVersion, findSource, startProject };
