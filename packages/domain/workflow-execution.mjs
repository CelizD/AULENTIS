import { simulateWorkflow } from "./workflow-simulation.mjs";

/**
 * F09.03 sandbox planner. Independent of persistence and authorization.
 * Completed decisions are trusted, previously authorized persisted outcomes;
 * never accept them directly from the client. Action nodes are a hard boundary
 * for F09.04 (no delivery or execution in this module).
 */
export function planWorkflowRun(draft, fields, input, completed) {
  const decisions = Object.create(null),
    tasks = new Set();
  for (const row of completed) {
    if (row.kind === "approval" && ["approve", "reject"].includes(row.outcome))
      decisions[row.nodeId] = row.outcome;
    else if (row.kind === "task" && row.outcome === "complete")
      tasks.add(row.nodeId);
    else throw new Error("INVALID_PERSISTED_DECISION");
  }
  const preview = simulateWorkflow(draft, fields, { ...input, decisions });
  const state = (status, nodeId = null, kind = null, error = null) =>
    Object.freeze({ status, nodeId, kind, error });
  if (preview.status === "not_triggered") return state("not_triggered");
  if (
    preview.status === "invalid_input" ||
    preview.status === "invalid_workflow"
  )
    return state(
      "failed",
      preview.error?.nodeId ?? null,
      null,
      preview.error?.code ?? "INVALID_WORKFLOW",
    );
  for (const step of preview.steps) {
    if (step.type === "task" && !tasks.has(step.nodeId))
      return state("waiting_task", step.nodeId, "task");
    if (step.type === "approval" && !Object.hasOwn(decisions, step.nodeId))
      return state("waiting_task", step.nodeId, "approval");
    if (step.type === "action")
      return state("waiting_action", step.nodeId, "action");
    if (step.type === "end") return state("completed", step.nodeId, "end");
  }
  return state(
    "failed",
    preview.error?.nodeId ?? null,
    null,
    preview.error?.code ?? "INVALID_TRANSITION",
  );
}
