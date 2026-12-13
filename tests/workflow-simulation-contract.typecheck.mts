import {
  simulateWorkflow,
  type WorkflowTrigger,
  type HypotheticalEvent,
} from "@aulentis/domain/workflow-simulation";
const t: WorkflowTrigger = {
  contractVersion: 1,
  kind: "scheduled_date",
  config: { date: "2028-02-29" },
};
const e: HypotheticalEvent = { kind: "scheduled_date", date: "2028-02-29" };
const r = simulateWorkflow({}, [], {
  trigger: t,
  event: e,
  values: {},
  decisions: {},
});
const noEffects: false = r.effectsApplied;
void noEffects;
// @ts-expect-error preview is immutable
r.steps.push({});
// @ts-expect-error no arbitrary delivery kinds
const invalid: WorkflowTrigger["kind"] = "webhook";
void invalid;
