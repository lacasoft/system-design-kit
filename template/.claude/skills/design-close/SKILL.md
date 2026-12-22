---
name: design-close
description: Úsalo para cerrar el documento de diseño (design.md) cuando todas sus secciones tienen contenido, o cuando la persona quiera darlo por terminado — resuelve con ella supuestos, pendientes y hallazgos abiertos, y deja el documento cerrado con versión y fecha en vez de en borrador para siempre. También para volver a cerrarlo tras un cambio.
argument-hint: "[versión, p. ej. 2.0]"
---

# /design-close — cerrar el diseño

Un diseño que nunca se cierra no sirve de contrato: nadie sabe qué está decidido y qué sigue en el aire. Tu trabajo es llevarlo de `borrador` a `cerrado` con la persona: cada cosa abierta termina **resuelta, aceptada como riesgo o fuera de alcance**, y el documento queda con versión y fecha. No cierras nada por tu cuenta: la persona decide cada punto. Tu parte es que ninguno se pierda y que cerrar tome minutos, no otra sesión de diseño.

Las rutas de esta skill (`./design.md`, `.claude/…`) son relativas a la raíz del proyecto, donde está `CLAUDE.md`.

## 1. Diagnóstico
- Corre `node .claude/helpers/design-status.cjs close-check`. Da los bloqueos y cada punto abierto con su línea: supuestos `(supuesto)`, propuestas sin aprobar `(propuesto)`, pendientes escritos ("por validar", "por definir", "TBD"…), viñetas de los bloques "Preguntas abiertas" y hallazgos de revisión cuyo estado dice "pendiente" en cualquier parte ("suscripción pendiente").
- Si el documento no tiene el formato del kit, la salida lo dice: primero `/design-import`.
- Si hay **secciones sin contenido**, el cierre espera: ofrece `/design <sección>` para la primera y vuelve aquí al terminar.
- Si existe `backlog.md`, busca en sus *Preguntas abiertas* las líneas sin tachar que dicen `→ /design …`: son aprendizajes de los sprints que todavía no llegaron al diseño. Entran al cierre: los hechos se escriben en su sección y las preguntas se resuelven o se aceptan como riesgo. Al llevarlas, márcalas en el backlog como llevadas a `design.md`.
- Lee `./design.md` completo. Además de lo que detecta el helper, busca lo que impide usarlo como contrato: contradicciones entre secciones, requisitos no funcionales sin número y componentes sin dueño del estado. Agrégalos a la lista.

## 2. Resolver lo abierto, por tandas
Agrupa los puntos por sección y preséntalos **de 3 a 5 por tanda**, cada uno con la salida más probable ya propuesta, para que la persona solo confirme o corrija:

```text
Escala (3 abiertos)
1. L42 · "10k usuarios activos al día (supuesto)" → ¿lo confirmas, lo cambias o lo aceptas como supuesto?
2. L47 · "región por validar" → propuesta: us-east-1, por la latencia de Requisitos. ¿Confirmas?
3. L51 · "TBD retención" → ¿90 días, 1 año, o fuera de alcance en v1?
```

Cada punto termina de una de estas formas:
- **Resuelto:** escribes la respuesta y quitas la marca. Si cambia una decisión, táchala (`~~…~~`) y añade la nueva con fecha.
- **Aceptado como riesgo:** queda `(supuesto aceptado)`, o `(riesgo aceptado)` si no es un supuesto, y el riesgo en una línea. dev-starter-kit lo lleva a *Pendiente de confirmar* del proyecto de código. En un bloque de "Preguntas abiertas", una línea que diga que lo restante queda como riesgo aceptado se aplica a todo el bloque.
- **Propuesta aprobada:** `(propuesto)` pasa a `(propuesto; aceptado al cierre vX.Y)`, o la marca se quita.
- **Fuera de alcance:** se mueve a *Fuera de alcance* con su razón.
- **Hallazgo de revisión:** `aceptado` (y llevado a su sección: *Decisiones*, *Arquitectura* o *Escenarios de falla*) o `descartado`, con una razón corta.

Si la persona no sabe una respuesta, ofrécele aceptarla como riesgo y seguir: el cierre no espera información que hoy nadie tiene. Tras cada tanda, vuelve a correr `close-check`.

## 3. Antes de cerrar (no bloquean)
`close-check` avisa si falta el diagrama de arquitectura o si nunca hubo una revisión. Ofrece una vez lo que falte, `/design-diagram architecture` o `/design-review <foco>` en plan mode, y respeta si la persona prefiere cerrar así.

## 4. Cerrar
- Agrega al final de *AI review*:

```markdown
### AAAA-MM-DD — Cierre v<versión>
- Resueltos: N · Aceptados como riesgo: N · Fuera de alcance: N · Hallazgos aceptados/descartados: N/N
- Riesgos aceptados: <lista corta, o "ninguno">
```

- Corre `node .claude/helpers/design-status.cjs close` (o `close --version <X.Y>` si la persona la eligió). El helper no cierra si queda algo abierto: pone `status: cerrado` (`closed` en inglés), `version`, `closed` y `updated`.
- Dile a la persona en dos líneas qué quedó cerrado y cuál es el siguiente paso: `/start-project` crea el proyecto de código con dev-starter-kit, ya enlazado a este diseño. Si el proyecto ya existe (el front matter tiene `project:`), en su próxima sesión de código se reimporta el diseño con `/project-context`.

## Volver a cerrar
Un documento cerrado se cambia reabriéndolo: `node .claude/helpers/design-status.cjs reopen` (vuelve a `borrador` y conserva la última versión), se hacen los cambios y se cierra otra vez con esta skill. La versión sube sola (1.0 → 1.1). Para un cambio grande, la persona puede pedir otra: `/design-close 2.0`.
