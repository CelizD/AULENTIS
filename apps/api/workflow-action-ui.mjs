import { escape, contextField } from "./admin.mjs";
const states = {
  queued: "En cola",
  leased: "En ejecución",
  delivered: "Entregado",
  dead_letter: "Fallido definitivamente",
  cancelled: "Cancelado",
};
/** @param {Awaited<ReturnType<import("@aulentis/database/security/store.mjs").SecurityStore["workflowActionJobs"]>>} result @param {string} binding */
export function renderFlowJobs(result, binding) {
  return `<main><h1>Cola de automatización</h1><p>Sandbox: efectos internos únicamente. Los trabajos fallidos definitivamente requieren una nueva ejecución; cancelar no revierte efectos entregados.</p><ul>${result.counts.map((r) => `<li>${states[r.state]}: ${r.count}</li>`).join("")}</ul><div class="studio-table"><table><thead><tr><th>Ejecución</th><th>Acción</th><th>Estado</th><th>Intentos</th><th>Próximo plazo</th><th>Control</th></tr></thead><tbody>${result.items.map((j) => `<tr><td><a href="/auth/flow-runs/${escape(j.run_id)}">${escape(j.run_id)}</a> · ${escape(j.node_id)}</td><td>${escape(j.kind)}</td><td>${states[j.state]}${j.error_code ? ` · ${escape(j.error_code)}` : ""}</td><td>${j.attempts}/3</td><td>${["queued", "leased"].includes(j.state) ? escape(String(j.lease_until ?? j.available_at)) : "—"}</td><td>${["queued", "leased"].includes(j.state) ? `<form method="post" action="/auth/flow-jobs/${escape(j.job_id)}/cancel">${contextField(binding)}<input type="hidden" name="expected_revision" value="${j.run_revision}"><button>Cancelar ejecución</button></form>` : "—"}</td></tr>`).join("")}</tbody></table></div>${result.items.length ? "" : "<p>No hay trabajos.</p>"}</main>`;
}
