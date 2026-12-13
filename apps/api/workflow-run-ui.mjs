import { escape, contextField } from "./admin.mjs";
import { randomUUID } from "node:crypto";
/** @typedef {import("@aulentis/database/security/store.mjs").WorkflowRunItem} Run */
/** @typedef {import("@aulentis/database/security/store.mjs").WorkflowTaskItem} Task */
/** @typedef {import("@aulentis/database/security/store.mjs").WorkflowRunDetail} Detail */
const states = {
  waiting_task: "Esperando tarea",
  waiting_action: "Esperando worker",
  cancelled: "Cancelado",
  completed: "Completado",
  failed: "Fallido",
};
/** @param {Run[]} items @param {string} binding @param {boolean} admin */
export function renderFlowRuns(items, binding, admin) {
  const sample = {
    workflowId: "",
    triggerId: "",
    triggerRevision: 1,
    requesterSubject: "requester-synthetic-a",
    assignments: {},
    event: { kind: "api_event", name: "demo.received" },
    values: {},
  };
  return `<main><h1>Ejecuciones de automatización</h1><p>Solo sandbox sintético. Los workers registran efectos internos sintéticos; no realizan envíos externos.</p><p><a href="/auth/flow-tasks">Mi bandeja de tareas</a></p>${admin ? `<form method="post" action="/auth/flow-runs/${randomUUID()}/start">${contextField(binding)}<label>Solicitud sintética (JSON: workflow, disparador versionado, solicitante, responsables por nodo y valores)<textarea name="payload" rows="14" required>${escape(JSON.stringify(sample, null, 2))}</textarea></label><button>Iniciar ejecución</button></form>` : ""}<h2>Ejecuciones accesibles</h2><div class="studio-table"><table><thead><tr><th>Ejecución</th><th>Revisión flujo</th><th>Estado</th><th>Nodo</th></tr></thead><tbody>${items.map((r) => `<tr><td><a href="/auth/flow-runs/${escape(r.run_id)}">${escape(r.run_id)}</a></td><td>${r.workflow_revision}</td><td>${states[r.state]}</td><td>${escape(r.node_id ?? "—")}</td></tr>`).join("")}</tbody></table></div>${items.length ? "" : "<p>No hay ejecuciones accesibles.</p>"}</main>`;
}
/** @param {Task[]} items @param {string} binding */
export function renderFlowTasks(items, binding) {
  return `<main><h1>Mi bandeja de tareas</h1><p>Solo se muestran tareas pendientes que te fueron asignadas y siguen autorizadas.</p><p><a href="/auth/flow-runs">Ejecuciones</a></p>${items.map((t) => `<section><h2>${escape(t.node_id)} · ${t.kind === "approval" ? "Aprobación" : "Tarea"}</h2><p>Run: ${escape(t.run_id)} · revisión ${t.revision}${t.escalated ? " · Escalada" : t.due_at ? " · Vence: " + escape(String(t.due_at)) : ""}</p><form method="post" action="/auth/flow-tasks/${escape(t.task_id)}/decide">${contextField(binding)}<input type="hidden" name="decision_id" value="${randomUUID()}"><input type="hidden" name="expected_revision" value="${t.revision}">${t.kind === "approval" ? '<button name="outcome" value="approve">Aprobar</button> <button name="outcome" value="reject">Rechazar</button>' : '<button name="outcome" value="complete">Completar tarea</button>'}</form></section>`).join("") || "<p>No tienes tareas pendientes.</p>"}</main>`;
}
/** @param {Detail} r */
export function renderFlowRun(r) {
  return `<main><p><a href="/auth/flow-runs">Ejecuciones</a></p><h1>Detalle de ejecución</h1><p role="status">${states[r.state]} · revisión ${r.revision}</p><p>Flujo revisión ${r.workflowRevision} · disparador revisión ${r.triggerRevision} · esquema revisión ${r.schemaRevision}</p>${r.initiatorSubject ? `<p>Inició: ${escape(r.initiatorSubject)}</p>` : ""}${r.error_code ? `<p role="alert">Error: ${escape(r.error_code)}</p>` : ""}<h2>Historial de transiciones</h2><ol>${r.history.map((v) => `<li>Revisión ${v.revision} · ${states[v.state]} · ${escape(v.node_id ?? "—")}${v.decision_id ? " · Decisión " + escape(v.decision_id) : v.action_job_id ? " · Trabajo " + escape(v.action_job_id) : v.deadline_task_id ? " · Vencimiento " + escape(v.deadline_task_id) : ""}</li>`).join("")}</ol><h2>Decisiones</h2><ul>${r.decisions.map((d) => `<li>${escape(d.node_id)} · ${escape(d.outcome)}${d.actor_subject ? " · " + escape(d.actor_subject) : ""}</li>`).join("")}</ul><p><a href="/auth/flow-tasks">Mi bandeja de tareas</a></p></main>`;
}
