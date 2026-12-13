import { randomUUID } from "node:crypto";
import { escape, contextField } from "./admin.mjs";

/** @param {unknown} value */
const json = (value) => escape(JSON.stringify(value, null, 2) ?? "null");
/** @param {{entity_id:string;name:string}[]} entities */
export function renderFormulaLanding(entities) {
  return `<main><h1>Fórmulas y cálculos</h1><p>Seleccione una entidad publicada de Studio. Los resultados se conservan por revisión y no modifican sus registros originales.</p><p><a href="/auth/formulas/jobs">Mis trabajos de cálculo</a></p><ul>${entities.map((e) => `<li><a href="/auth/formulas/entities/${escape(e.entity_id)}">${escape(e.name)}</a></li>`).join("")}</ul><form method="get" action="/auth/formulas"><label>UUID de entidad<input name="entity" required maxlength="36"></label><button>Consultar fórmulas</button></form></main>`;
}
/** @param {import("@aulentis/database/security/store.mjs").FormulaCatalog} catalog @param {import("@aulentis/database/security/store.mjs").FormulaPublication[]} history @param {string} binding */
export function renderFormulaCatalog(catalog, history, binding) {
  const base = "/auth/formulas/entities/" + escape(catalog.entity_id);
  const payload = {
    schemaRevision: catalog.schema_revision,
    expectedGraphRevision: catalog.latest?.graph_revision ?? 0,
    definitions:
      catalog.latest?.definitions.map(({ key, source }) => ({ key, source })) ??
      [],
  };
  const run = {
    entityId: catalog.entity_id,
    graphRevision: catalog.latest?.graph_revision ?? 0,
    recordIds: [],
    idempotencyKey: randomUUID(),
  };
  return `<main><h1>Publicaciones de fórmulas</h1><p>Esquema ${catalog.schema_revision} · Grafo ${catalog.latest?.graph_revision ?? 0}</p><h2>Campos disponibles</h2><ul>${catalog.fields.map((f) => `<li>${escape(f.key)} · ${escape(f.type)}</li>`).join("")}</ul><form method="post" action="${base}/publish">${contextField(binding)}<label>Definiciones (JSON)<textarea name="payload" rows="14" required>${json(payload)}</textarea></label><button>Publicar nueva revisión</button></form>${catalog.latest ? `<form method="post" action="/auth/formulas/jobs">${contextField(binding)}<label>Solicitud de recálculo (JSON; agregue UUID de registros)<textarea name="payload" rows="8" required>${json(run)}</textarea></label><button>Encolar recálculo</button></form>` : ""}<h2>Historial inmutable</h2>${history.map((p) => `<details><summary>Grafo ${p.graph_revision} · esquema ${p.schema_revision}</summary><pre>${json(p.definitions)}</pre></details>`).join("")}</main>`;
}
/** @param {NonNullable<import("@aulentis/database/security/store.mjs").FormulaJob["outcome"]>} outcome */
function renderExplanation(outcome) {
  const r = outcome.result;
  if (!r)
    return `<h2>Explicación y diferencias</h2><p role="status">${escape(outcome.error_code ?? "Sin resultado")}</p>`;
  const marks = {
    added: "Nuevo",
    changed: "Cambió",
    unchanged: "Sin cambios",
    removed: "Retirado",
  };
  const rows = r.differences
    .map((d) => {
      const item = r.results.find((x) => x.key === d.key);
      return `<tr><th scope="row">${escape(d.key)}</th><td>${item ? json(item.result.value) : "—"}</td><td>${marks[d.kind]}</td><td>${r.recalculated.includes(d.key) ? "Recalculado" : item ? "Reutilizado" : "—"}</td><td>${escape(item?.result.explanation.inputsRead.join(", ") ?? "")}</td></tr>`;
    })
    .join("");
  return `<h2>Explicación y diferencias</h2><p>${r.usedOperations} operaciones ejecutadas · ${r.recalculated.length} fórmulas recalculadas</p>${r.baseline ? `<p><a href="/auth/formulas/jobs/${escape(r.baseline.jobId)}/records/${escape(outcome.record_id)}">Consultar resultado anterior (grafo ${r.baseline.graphRevision}, registro ${r.baseline.recordRevision})</a></p>` : "<p>Sin resultado previo comparable.</p>"}<div class="studio-table"><table><thead><tr><th>Campo</th><th>Valor</th><th>Diferencia</th><th>Ejecución</th><th>Referencias utilizadas</th></tr></thead><tbody>${rows}</tbody></table></div><details><summary>Detalle técnico de cálculo</summary><pre>${json(outcome)}</pre></details>`;
}
/** @param {import("@aulentis/database/security/store.mjs").FormulaJob} job */
export function renderFormulaJob(job) {
  const path = "/auth/formulas/jobs/" + escape(job.id);
  return `<main><h1>Trabajo de recalculación</h1><p>Grafo ${job.graph_revision} · esquema ${job.schema_revision} · estado: ${escape(job.state)}</p><p>${job.processed}/${job.row_count} procesados · ${job.errors} errores</p><p><a href="${path}">Actualizar estado</a></p>${job.error_code ? `<p role="status">${escape(job.error_code)}</p>` : ""}${job.items ? `<div class="studio-table"><table><thead><tr><th>Registro</th><th>Revisión</th><th>Estado</th></tr></thead><tbody>${job.items.map((r) => `<tr><td>${r.state === "pending" ? escape(r.record_id) : `<a href="${path}/records/${escape(r.record_id)}">${escape(r.record_id)}</a>`}</td><td>${r.record_revision}</td><td>${escape(r.error_code ?? r.state)}</td></tr>`).join("")}</tbody></table></div>` : ""}${job.outcome ? renderExplanation(job.outcome) : ""}</main>`;
}

/** @param {import("@aulentis/database/security/store.mjs").FormulaJob[]} jobs */
export function renderFormulaJobs(jobs) {
  return `<main><h1>Mis trabajos de cálculo</h1><p><a href="/auth/formulas">Ir a publicaciones</a></p><div class="studio-table"><table><thead><tr><th>Trabajo</th><th>Grafo</th><th>Progreso</th><th>Estado</th></tr></thead><tbody>${jobs.map((j) => `<tr><td><a href="/auth/formulas/jobs/${escape(j.id)}">${escape(j.id)}</a></td><td>${j.graph_revision}</td><td>${j.processed}/${j.row_count}</td><td>${escape(j.state)}</td></tr>`).join("")}</tbody></table></div></main>`;
}
