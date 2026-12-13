import type { FormulaField } from "./formula.mjs";
import type { WorkflowNode, WorkflowRoute } from "./workflow.mjs";
export type TriggerKind = "record_changed" | "scheduled_date" | "api_event";
export type WorkflowTrigger = Readonly<
  { contractVersion: 1 } & (
    | { kind: "record_changed"; config: Readonly<{ field: string }> }
    | { kind: "scheduled_date"; config: Readonly<{ date: string }> }
    | { kind: "api_event"; config: Readonly<{ name: string }> }
  )
>;
export type HypotheticalEvent = Readonly<
  | { kind: "record_changed"; changedFields: readonly string[] }
  | { kind: "scheduled_date"; date: string }
  | { kind: "api_event"; name: string }
>;
export interface TriggerMatch {
  readonly kind: TriggerKind;
  readonly matched: boolean;
  readonly reason:
    | "MATCHED"
    | "EVENT_KIND_MISMATCH"
    | "EVENT_SELECTOR_MISMATCH";
}
export interface SimulationStep {
  readonly nodeId: string;
  readonly type: WorkflowNode["type"];
  readonly route: WorkflowRoute | null;
  readonly role: "admin" | "reviewer" | "requester" | null;
  readonly action: "audit_marker" | "notification_requested" | null;
  readonly condition: boolean | null;
}
export interface WorkflowSimulation {
  readonly contractVersion: 1;
  readonly mode: "simulation";
  readonly effectsApplied: false;
  readonly status:
    | "not_triggered"
    | "completed"
    | "awaiting_decision"
    | "invalid_workflow"
    | "invalid_input"
    | "condition_error";
  readonly trigger: TriggerMatch;
  readonly usedOperations: number;
  readonly steps: readonly SimulationStep[];
  readonly error: Readonly<{
    code: string;
    nodeId: string | null;
    causeCode: string | null;
  }> | null;
}
export const TRIGGER_CATALOG: readonly Readonly<{
  kind: TriggerKind;
  selector: "field" | "date" | "name";
}>[];
export const SIMULATION_LIMITS: Readonly<{
  inputs: 40;
  decisions: 30;
  inputBytes: 48000;
  maxOperations: 8192;
}>;
export class WorkflowSimulationError extends Error {
  readonly code: string;
  constructor(code: string);
}
export function normalizeTrigger(
  input: unknown,
  fields: readonly FormulaField[],
): WorkflowTrigger;
export function matchWorkflowTrigger(
  trigger: unknown,
  input: unknown,
  fields: readonly FormulaField[],
): TriggerMatch;
export function simulateWorkflow(
  draft: unknown,
  fields: readonly FormulaField[],
  input: unknown,
): WorkflowSimulation;
