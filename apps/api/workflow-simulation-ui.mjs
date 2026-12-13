import { escape, contextField } from "./admin.mjs";
/** @typedef {import("@aulentis/database/security/store.mjs").WorkflowDetail} Detail */
/** @typedef {import("@aulentis/database/security/store.mjs").WorkflowTriggerVersion} Trigger */
/** @typedef {import("@aulentis/database/security/store.mjs").WorkflowPreview} Preview */
const labels = {
  record_changed: "Cambio de campo",
  scheduled_date: "Fecha UTC",
  api_event: "Evento API",
};
const json = (/** @type {unknown} */ v) => escape(JSON.stringify(v, null, 2));
/** @param {Detail} detail @param {boolean} published */
function versions(detail, published) {
  return `<label>Revisión del flujo<select name="workflow_revision" required>${detail.history
    .filter(
      (v) =>
        v.schema_revision === detail.currentSchemaRevision &&
        (!published || v.state === "published"),
    )
    .map(
      (v) =>
        `<option value="${v.revision}">${v.revision} · ${v.state === "published" ? "Publicado" : "Borrador"}</option>`,
    )
    .join("")}</select></label>`;
}
/** @param {Trigger["definition"]} [definition] */
function selector(definition) {
  return `<label>Tipo de disparador<select name="kind">${Object.entries(labels)
    .map(
      ([kind, label]) =>
        `<option value="${kind}" ${definition?.kind === kind ? "selected" : ""}>${label}</option>`,
    )
    .join(
      "",
    )}</select></label><label>Selector (clave de campo, fecha AAAA-MM-DD o nombre del evento)<input name="selector" maxlength="64" value="${escape(definition ? Object.values(definition.config)[0] : "")}" required></label>`;
}
/** @param {string} binding @param {unknown} event */
function previewInputs(binding, event) {
  return `${contextField(binding)}<label>Evento hipotético (JSON)<textarea name="event" required rows="4">${json(event)}</textarea></label><label>Valores sintéticos por clave (JSON)<textarea name="values" required rows="4">{}</textarea></label><label>Decisiones hipotéticas por nodo (approve/reject, JSON)<textarea name="decisions" required rows="3">{}</textarea></label><button>Simular sin ejecutar</button>`;
}
/** @param {string} id @param {Detail} detail @param {Trigger[]} items @param {string} binding @param {string} newId */
export function renderWorkflowTriggers(id, detail, items, binding, newId) {
  const base = "/auth/workflows/" + escape(id);
  const current = detail.history.filter(
    (v) => v.schema_revision === detail.currentSchemaRevision,
  );
  const enabled = current.some((v) => v.state === "published");
  const field = detail.fields.find(
    (f) => !["attachment", "relation"].includes(f.type),
  )?.key;
  const sample = field
    ? { kind: "record_changed", changedFields: [field] }
    : { kind: "api_event", name: "demo.received" };
  const rows = items
    .map((row) => {
      const d = row.definition;
      const event =
        d.kind === "record_changed"
          ? { kind: d.kind, changedFields: [d.config.field] }
          : { kind: d.kind, ...d.config };
      return `<section><h3>${labels[d.kind]} · ${escape(Object.values(d.config)[0])}</h3><p>Disparador revisión ${row.revision} · flujo revisión ${row.workflow_revision} · configuración, no activación</p>${current.some((v) => v.revision === row.workflow_revision) ? `<form method="post" action="${base}/simulate"><input type="hidden" name="source" value="registered"><input type="hidden" name="trigger_id" value="${escape(row.trigger_id)}"><input type="hidden" name="trigger_revision" value="${row.revision}">${previewInputs(binding, event)}</form>` : "<p>Esquema desactualizado; registra otra revisión antes de simular.</p>"}${enabled && row.revision < 30 ? `<details><summary>Nueva revisión del disparador</summary><form method="post" action="${base}/triggers/${escape(row.trigger_id)}/register">${contextField(binding)}<input type="hidden" name="expected_revision" value="${row.revision}">${versions(detail, true)}${selector(d)}<button>Registrar revisión</button></form></details>` : ""}</section>`;
    })
    .join("");
  return `<main><p><a href="${base}">Volver al editor</a></p><h1>Disparadores y simulación</h1><p>Solo sandbox. Usa valores ficticios; no se crean tareas, no se envían mensajes ni se modifican registros.</p><p>${escape(detail.latest.snapshot.name)}</p><h2>Catálogo de campos</h2><ul>${detail.fields.map((f) => `<li>${escape(f.key)} · ${escape(f.type)}</li>`).join("")}</ul><h2>Registrar disparador</h2>${enabled && items.length < 10 ? `<form method="post" action="${base}/triggers/${escape(newId)}/register">${contextField(binding)}<input type="hidden" name="expected_revision" value="0">${versions(detail, true)}${selector()}<button>Registrar configuración</button></form>` : "<p>Se requiere una revisión publicada con esquema vigente y espacio en el catálogo.</p>"}<h2>Simulación de candidato</h2>${current.length ? `<form method="post" action="${base}/simulate"><input type="hidden" name="source" value="candidate">${versions(detail, false)}${selector()}${previewInputs(binding, sample)}</form>` : "<p>No hay revisiones con esquema vigente.</p>"}<h2>Disparadores registrados</h2>${rows || "<p>No hay configuraciones registradas.</p>"}</main>`;
}
const statuses = {
  not_triggered: "No coincide con el disparador",
  completed: "Ruta completada en simulación",
  awaiting_decision: "Esperando decisión hipotética",
  invalid_workflow: "Definición inválida",
  invalid_input: "Valores inválidos",
  condition_error: "Error de condición",
};
/** @param {Preview} result */
export function renderWorkflowPreview(result) {
  return `<main><p><a href="/auth/workflows/${escape(result.workflowId)}/triggers">Volver a disparadores y simulación</a></p><h1>Resultado de simulación</h1><p role="status">${statuses[result.status]}</p><p>Flujo revisión ${result.workflowRevision} · esquema ${result.schemaRevision} · ${result.source === "registered" ? "disparador registrado, revisión " + result.triggerRevision : "candidato"}</p><p><strong>Sin efectos reales</strong> · ${result.usedOperations} operaciones · ${escape(result.trigger.reason)}</p>${result.error ? `<p role="alert">Error: ${escape(result.error.code)}${result.error.nodeId ? " · Nodo: " + escape(result.error.nodeId) : ""}${result.error.causeCode ? " · Causa: " + escape(result.error.causeCode) : ""}</p>` : ""}<h2>Ruta prevista</h2><div class="studio-table"><table><thead><tr><th>Nodo</th><th>Tipo</th><th>Ruta</th><th>Rol previsto</th><th>Acción hipotética</th></tr></thead><tbody>${result.steps.map((s) => `<tr><td>${escape(s.nodeId)}</td><td>${escape(s.type)}</td><td>${escape(s.route ?? "—")}</td><td>${escape(s.role ?? "—")}</td><td>${escape(s.action ?? "—")}</td></tr>`).join("")}</tbody></table></div>${result.steps.length ? "" : "<p>No se recorrieron nodos.</p>"}</main>`;
}
