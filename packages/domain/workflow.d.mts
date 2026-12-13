import type { CompiledFormula, FormulaField } from "./formula.mjs";
export type WorkflowNode = Readonly<
  { id: string; label: string } & (
    | { type: "start" | "end"; config: Readonly<Record<string, never>> }
    | { type: "condition"; config: Readonly<{ source: string }> }
    | {
        type: "task";
        config: Readonly<{ role: "admin" | "reviewer" | "requester" }>;
      }
    | {
        type: "approval";
        config: Readonly<{ role: "admin" | "reviewer"; separation: true }>;
      }
    | {
        type: "action";
        config: Readonly<{ action: "audit_marker" | "notification_requested" }>;
      }
  )
>;
export type WorkflowRoute = "next" | "true" | "false" | "approve" | "reject";
export type WorkflowEdge = Readonly<{
  from: string;
  to: string;
  route: WorkflowRoute;
}>;
export interface WorkflowDraft {
  readonly contractVersion: 1;
  readonly entityId: string;
  readonly schemaRevision: number;
  readonly name: string;
  readonly nodes: readonly WorkflowNode[];
  readonly edges: readonly WorkflowEdge[];
}
export const WORKFLOW_LIMITS: Readonly<{
  nodes: 30;
  edges: 60;
  source: 1024;
  name: 100;
  label: 80;
  bytes: 48000;
}>;
export const WORKFLOW_ROUTES: Readonly<
  Record<WorkflowNode["type"], readonly WorkflowRoute[]>
>;
export class WorkflowValidationError extends Error {
  readonly code: string;
  readonly nodeId: string | null;
  constructor(code: string, nodeId?: string | null);
}
export function normalizeWorkflowDraft(input: unknown): WorkflowDraft;
export function compileWorkflow(
  input: unknown,
  fields: readonly FormulaField[],
): Readonly<{
  contractVersion: 1;
  draft: WorkflowDraft;
  startId: string;
  order: readonly string[];
  conditions: readonly Readonly<{ id: string; compiled: CompiledFormula }>[];
}>;
