export type WorkflowActionClaim =
  | { kind: "leased"; jobId: string; leaseToken: string; attempt: number }
  | { kind: "dead_letter" };
export function claimWorkflowAction(
  pool: unknown,
  tenant: string,
  options?: { leaseMs?: number },
): Promise<WorkflowActionClaim | null>;
export function finishWorkflowAction(
  pool: unknown,
  tenant: string,
  jobId: string,
  leaseToken: string,
  options?: { outcome?: "delivered" | "retry" },
): Promise<boolean>;
export function processWorkflowAction(
  pool: unknown,
  tenant: string,
): Promise<boolean>;
