import type { FormulaField } from "./formula.mjs";
export type PersistedWorkflowDecision = Readonly<
  { nodeId: string } & (
    | { kind: "task"; outcome: "complete" }
    | { kind: "approval"; outcome: "approve" | "reject" }
    | { kind: "action"; outcome: "delivered" }
  )
>;
export interface WorkflowRunPlan {
  readonly status:
    | "not_triggered"
    | "failed"
    | "waiting_task"
    | "waiting_action"
    | "completed";
  readonly nodeId: string | null;
  readonly kind: "task" | "approval" | "action" | "end" | null;
  readonly error: string | null;
}
export function planWorkflowRun(
  draft: unknown,
  fields: readonly FormulaField[],
  input: { trigger: unknown; event: unknown; values: unknown },
  completed: readonly PersistedWorkflowDecision[],
): WorkflowRunPlan;
