import {
  compileWorkflow,
  normalizeWorkflowDraft,
  type WorkflowDraft,
} from "@aulentis/domain/workflow";
const draft = normalizeWorkflowDraft({});
const compiled = compileWorkflow(draft, []);
const check: WorkflowDraft = compiled.draft;
void check;
// @ts-expect-error immutable draft
draft.name = "new";
// @ts-expect-error immutable order
compiled.order.push("start");
// @ts-expect-error arbitrary node type disallowed
const invalid: WorkflowDraft["nodes"][number]["type"] = "shell";
void invalid;
