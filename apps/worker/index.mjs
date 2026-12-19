import { processNotificationDelivery } from "@aulentis/database/security/notification-outbox.mjs";
import { processWorkflowDeadline } from "@aulentis/database/security/workflow-deadlines.mjs";
import { processWorkflowAction } from "@aulentis/database/security/workflow-actions.mjs";
import { processFormulaJob } from "@aulentis/database/security/formula-calculations.mjs";
import { config } from "@aulentis/runtime";
import { createPool } from "@aulentis/database/security/pool.mjs";
import { processExport } from "@aulentis/database/security/export-jobs.mjs";
import { serializeExport } from "./export-file.mjs";
import { setTimeout as sleep } from "node:timers/promises";

config();
const formulas = process.env.AULENTIS_FORMULA_TEST === "1";
const exportsEnabled = process.env.AULENTIS_EXPORT_TEST === "1";
const workflows = process.env.AULENTIS_WORKFLOW_TEST === "1";
const notifications = process.env.AULENTIS_NOTIFICATION_TEST === "1";
if (
  [formulas, exportsEnabled, workflows, notifications].filter(Boolean).length >
  1
)
  throw new Error("Select one sandbox worker mode");
if (!formulas && !exportsEnabled && !workflows && !notifications) {
  console.log(JSON.stringify({ event: "worker.idle", mode: "demo" }));
  const timer = setInterval(() => {}, 60000);
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => clearInterval(timer));
} else {
  const tenant =
    (notifications
      ? process.env.AULENTIS_NOTIFICATION_TENANT
      : workflows
        ? process.env.AULENTIS_WORKFLOW_TENANT
        : formulas
          ? process.env.AULENTIS_FORMULA_TENANT
          : process.env.AULENTIS_EXPORT_TENANT) ?? "";
  let url;
  try {
    url = new URL(process.env.DATABASE_URL ?? "");
  } catch {
    throw new Error("Invalid synthetic worker configuration");
  }
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
      tenant,
    ) ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  )
    throw new Error("Invalid synthetic worker configuration");
  const pool = createPool(url.href);
  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => {
      stopping = true;
    });
  console.log(
    JSON.stringify({
      event: notifications
        ? "worker.notifications.started"
        : workflows
          ? "worker.workflows.started"
          : formulas
            ? "worker.formulas.started"
            : "worker.exports.started",
      mode: "demo",
    }),
  );
  // Process at most one of each per cycle so a deadline backlog cannot starve action jobs.
  const workflowTick = async () => {
    const due = await processWorkflowDeadline(pool, tenant);
    const action = await processWorkflowAction(pool, tenant);
    return due || action;
  };
  try {
    while (!stopping) {
      try {
        if (
          !(await (notifications
            ? processNotificationDelivery(pool, tenant)
            : workflows
              ? workflowTick()
              : formulas
                ? processFormulaJob(pool, tenant)
                : processExport(pool, tenant, serializeExport)))
        )
          await sleep(1000);
      } catch {
        // No database URLs, errors, job payloads, identifiers or source values in logs.
        console.log(
          JSON.stringify({
            event: notifications
              ? "worker.notifications.retry"
              : workflows
                ? "worker.workflows.retry"
                : formulas
                  ? "worker.formulas.retry"
                  : "worker.exports.retry",
          }),
        );
        await sleep(1000);
      }
    }
  } finally {
    await pool.end();
  }
}
