import type {
  WorkflowTrigger,
  WorkflowSimulation,
  TRIGGER_CATALOG,
} from "../../domain/workflow-simulation.mjs";
import type { WorkflowDraft } from "../../domain/workflow.mjs";
import type { FormulaField } from "../../domain/formula.mjs";
export function secret(): string;
export function hash(value: string): string;
export function validTenant(value: unknown): value is string;
export class SecurityError extends Error {
  status: number;
  constructor(status: number, code: string);
}
export interface Identity {
  subject: string;
  sid: string;
  mfa: boolean;
}
export interface Actor {
  institutionId: string;
  subject: string;
  role: string;
  mfa: boolean;
}
export interface OrganizationRow {
  id: string;
  name: string;
  active: boolean;
  revision: number;
  campus_id?: string;
  parent_id?: string | null;
  building_id?: string | null;
  department_id?: string;
}
export type OrganizationTree = Record<
  "campuses" | "buildings" | "departments" | "positions",
  OrganizationRow[]
>;
export interface MembershipDetail {
  subject: string;
  role: string;
  active: boolean;
  revision: number;
  scopes: { campus_id: string; department_id: string | null }[];
}
export interface InstitutionalSettings {
  version: number;
  locale: string;
  timezone: string;
  currency: string;
  brand_name: string;
  primary_color: string;
  secondary_color: string;
  campus_label: string;
  department_label: string;
  week_start: number;
  holidays: string[];
  created_at: Date | null;
  actor_subject: string | null;
}
export interface InstitutionalContext {
  institution: { id: string; name: string };
  campuses: { id: string; name: string }[];
  campus_id: string | null;
  role: string;
  mfa: boolean;
}
export interface ExportJob {
  id: string;
  entity_id: string;
  schema_revision: number;
  format: "csv" | "xlsx";
  locale: "es-MX" | "en-US";
  fields: string[];
  row_count: number;
  state: "queued" | "ready" | "failed" | "expired";
  error_code: string | null;
  created_at: Date;
  expires_at: Date;
  artifact_hash: string | null;
}
export interface FormulaPublication {
  entity_id: string;
  graph_revision: number;
  schema_revision: number;
  definitions: { key: string; source: string; revision: number }[];
  created_at: Date;
}
export interface FormulaCatalog {
  entity_id: string;
  schema_revision: number;
  fields: { key: string; type: string; required: boolean; currency?: string }[];
  latest: FormulaPublication | null;
}
export interface FormulaJob {
  id: string;
  entity_id: string;
  graph_revision: number;
  schema_revision: number;
  row_count: number;
  state: "queued" | "completed" | "failed";
  error_code: string | null;
  processed: number;
  errors: number;
  items?: {
    record_id: string;
    record_revision: number;
    state: string;
    error_code: string | null;
  }[];
  outcome?: {
    record_id: string;
    record_revision: number;
    state: string;
    error_code: string | null;
    result: {
      version: 1;
      policyVersion: 1;
      baseline: {
        jobId: string;
        graphRevision: number;
        recordRevision: number;
      } | null;
      recalculated: string[];
      usedOperations: number;
      results: {
        key: string;
        revision: number;
        result: {
          value: unknown;
          explanation: {
            inputsRead: string[];
            branches: { path: string; chosen: string }[];
          };
        };
      }[];
      differences: {
        key: string;
        kind: "added" | "changed" | "unchanged" | "removed";
      }[];
    } | null;
  };
}
export interface WorkflowVersion {
  workflow_id: string;
  revision: number;
  entity_id: string;
  schema_revision: number;
  state: "draft" | "published";
  snapshot: WorkflowDraft;
  created_at: string;
}
export interface WorkflowDetail {
  latest: WorkflowVersion;
  history: Pick<
    WorkflowVersion,
    "revision" | "state" | "schema_revision" | "created_at"
  >[];
  fields: FormulaField[];
  currentSchemaRevision: number | null;
  validation: { valid: boolean; code: string | null; nodeId: string | null };
}
export interface WorkflowTriggerVersion {
  workflow_id: string;
  trigger_id: string;
  revision: number;
  workflow_revision: number;
  kind: WorkflowTrigger["kind"];
  definition: WorkflowTrigger;
  created_at: string;
}
export interface WorkflowPreview extends WorkflowSimulation {
  workflowId: string;
  workflowRevision: number;
  schemaRevision: number;
  source: "candidate" | "registered";
  triggerId: string | null;
  triggerRevision: number | null;
}
export interface WorkflowRunState {
  revision: number;
  state:
    | "waiting_task"
    | "waiting_action"
    | "completed"
    | "failed"
    | "cancelled";
  node_id: string | null;
  task_id: string | null;
  error_code: string | null;
  created_at: string;
}
export interface WorkflowRunReceipt extends WorkflowRunState {
  runId: string;
  workflowId: string;
  workflowRevision: number;
  triggerId: string;
  triggerRevision: number;
  schemaRevision?: number;
  replayed?: boolean;
}
/** Admin-only durable source references; absent for requesters. */
export interface WorkflowRunCause {
  decision_id?: string | null;
  action_job_id?: string | null;
  deadline_task_id?: string | null;
}
export interface WorkflowRunDetail
  extends WorkflowRunReceipt, WorkflowRunCause {
  initiatorSubject?: string;
  history: (WorkflowRunState & WorkflowRunCause)[];
  decisions: {
    node_id: string;
    outcome: "approve" | "reject" | "complete";
    expected_revision: number;
    created_at: string;
    actor_subject?: string;
  }[];
}
export interface WorkflowRunItem {
  run_id: string;
  workflow_id: string;
  workflow_revision: number;
  trigger_id: string;
  trigger_revision: number;
  revision: number;
  state: WorkflowRunState["state"];
  node_id: string | null;
  created_at: string;
}
export interface WorkflowTaskItem {
  due_at: string | null;
  escalated: boolean;
  task_id: string;
  run_id: string;
  node_id: string;
  kind: "task" | "approval";
  revision: number;
  created_at: string;
}
export type WorkflowActionState =
  | "queued"
  | "leased"
  | "delivered"
  | "dead_letter"
  | "cancelled";
export interface WorkflowActionJob {
  job_id: string;
  run_id: string;
  run_revision: number;
  node_id: string;
  kind: "audit_marker" | "notification_requested";
  state: WorkflowActionState;
  attempts: number;
  available_at: string;
  lease_until: string | null;
  error_code: string | null;
  created_at: string;
}
export interface WorkflowDeadlineDashboard {
  policies: {
    workflow_id: string;
    workflow_revision: number;
    node_id: string;
    revision: number;
    calendar: "continuous" | "weekdays_utc";
    sla_seconds: number;
    escalation_subject: string | null;
    created_at: string;
  }[];
  tasks: {
    task_id: string;
    run_id: string;
    node_id: string;
    kind: "task" | "approval";
    assigned_subject: string;
    assigned_role: string;
    revision: number;
    due_at: string | null;
    policy_revision: number | null;
    outcome: "expired" | "escalated" | null;
    escalation_subject: string | null;
  }[];
  delegations: {
    delegation_id: string;
    task_id: string;
    delegate_subject: string;
    starts_at: string;
    ends_at: string;
    actor_subject: string;
    revoked_at: string | null;
  }[];
}
export type NotificationEvent =
  | "workflow.task_pending"
  | "workflow.run_finished"
  | "workflow.notification_requested";
export type NotificationChannel = "in_app" | "email";
export interface NotificationPreference {
  event: NotificationEvent;
  channel: NotificationChannel;
  enabled: boolean;
  revision: number;
}
export interface NotificationPreferences {
  contractVersion: 1;
  events: {
    event: NotificationEvent;
    label: string;
    source: string;
    audience: string;
    mandatory: false;
  }[];
  preferences: NotificationPreference[];
}
export interface NotificationAudiencePreview {
  contractVersion: 1;
  mode: "preview";
  event: NotificationEvent;
  sourceId: string;
  eventKey: string;
  recipients: {
    subject: string;
    membershipRevision: number;
    channel: NotificationChannel;
    preferenceRevision: number;
  }[];
  effectsApplied: false;
}
export interface NotificationTemplate {
  event: NotificationEvent;
  channel: NotificationChannel;
  locale: "es-MX" | "en-US";
  revision: number;
  subject: string;
  body: string;
}
export interface NotificationTemplateDetail extends NotificationTemplate {
  variables: string[];
  scenarios: string[];
}
export interface NotificationTemplatePreview {
  contractVersion: 1;
  mode: "preview";
  effectsApplied: false;
  event: NotificationEvent;
  channel: NotificationChannel;
  locale: "es-MX" | "en-US";
  scenario: string;
  subject: string;
  text: string;
  html: string;
}
export interface SecurityStore {
  listNotificationDeliveries(cookie: string): Promise<{
    contractVersion: 1;
    mode: "synthetic";
    pending: number;
    counts: { state: string; count: number }[];
    circuits: {
      channel: NotificationChannel;
      failures: number;
      open_until: string | null;
    }[];
    items: unknown[];
  }>;
  replayNotificationDelivery(
    cookie: string,
    id: string,
    input: unknown,
  ): Promise<unknown>;

  listNotificationTemplates(
    cookie: string,
  ): Promise<{ contractVersion: 1; templates: NotificationTemplateDetail[] }>;
  readNotificationTemplate(
    cookie: string,
    input: unknown,
  ): Promise<NotificationTemplateDetail>;
  previewNotificationTemplate(
    cookie: string,
    input: unknown,
  ): Promise<NotificationTemplatePreview>;
  saveNotificationTemplate(
    cookie: string,
    input: unknown,
  ): Promise<NotificationTemplate>;
  notificationPreferences(cookie: string): Promise<NotificationPreferences>;
  setNotificationPreference(
    cookie: string,
    input: unknown,
  ): Promise<NotificationPreference>;
  previewNotificationAudience(
    cookie: string,
    input: unknown,
  ): Promise<NotificationAudiencePreview>;
  workflowDeadlineDashboard(cookie: string): Promise<WorkflowDeadlineDashboard>;
  registerWorkflowSla(
    cookie: string,
    input: unknown,
  ): Promise<WorkflowDeadlineDashboard["policies"][number]>;
  delegateWorkflowTask(
    cookie: string,
    id: string,
    input: unknown,
  ): Promise<{
    delegation_id: string;
    task_id: string;
    delegate_subject: string;
    starts_at: string;
    ends_at: string;
    replayed: boolean;
  }>;
  revokeWorkflowDelegation(
    cookie: string,
    id: string,
    input: unknown,
  ): Promise<{ delegation_id: string; replayed: boolean }>;
  workflowActionJobs(cookie: string): Promise<{
    items: WorkflowActionJob[];
    counts: { state: WorkflowActionState; count: number }[];
  }>;
  cancelWorkflowAction(
    cookie: string,
    id: string,
    input: unknown,
  ): Promise<{ jobId: string; state: "cancelled"; replayed: boolean }>;
  startWorkflowRun(
    cookie: string,
    id: string,
    input: unknown,
  ): Promise<WorkflowRunReceipt>;
  decideWorkflowTask(
    cookie: string,
    id: string,
    input: unknown,
  ): Promise<WorkflowRunReceipt>;
  workflowRunDetail(cookie: string, id: string): Promise<WorkflowRunDetail>;
  workflowRunList(cookie: string): Promise<{ items: WorkflowRunItem[] }>;
  workflowTaskInbox(cookie: string): Promise<{ items: WorkflowTaskItem[] }>;
  workflowTriggers(
    cookie: string,
    id: string,
  ): Promise<{
    catalog: typeof TRIGGER_CATALOG;
    items: WorkflowTriggerVersion[];
  }>;
  workflowTriggerVersion(
    cookie: string,
    id: string,
    trigger: string,
    rev: number,
  ): Promise<WorkflowTriggerVersion>;
  registerWorkflowTrigger(
    cookie: string,
    id: string,
    trigger: string,
    input: unknown,
  ): Promise<WorkflowTriggerVersion>;
  previewWorkflow(
    cookie: string,
    id: string,
    input: unknown,
  ): Promise<WorkflowPreview>;
  workflowList(cookie: string): Promise<{
    items: (Omit<WorkflowVersion, "snapshot"> & { name: string })[];
  }>;
  workflowDetail(cookie: string, id: string): Promise<WorkflowDetail>;
  workflowVersion(
    cookie: string,
    id: string,
    revision: number,
  ): Promise<WorkflowVersion>;
  saveWorkflow(
    cookie: string,
    id: string,
    input: unknown,
  ): Promise<WorkflowVersion>;
  publishWorkflow(
    cookie: string,
    id: string,
    input: unknown,
  ): Promise<WorkflowVersion>;
  formulaCatalog(cookie: string, entity: string): Promise<FormulaCatalog>;
  formulaHistory(
    cookie: string,
    entity: string,
  ): Promise<{ items: FormulaPublication[] }>;
  publishFormula(
    cookie: string,
    entity: string,
    input: unknown,
  ): Promise<FormulaPublication>;
  enqueueFormula(cookie: string, input: unknown): Promise<FormulaJob>;
  formulaJobs(cookie: string): Promise<{ items: FormulaJob[] }>;
  formulaJob(
    cookie: string,
    id: string,
    record?: string | null,
  ): Promise<FormulaJob>;

  exportCatalog(
    cookie: string,
    selected: string | null,
  ): Promise<{ entity_id: string; name: string }[]>;
  enqueueExport(cookie: string, input: unknown): Promise<ExportJob>;
  exportStatus(cookie: string, id: string): Promise<ExportJob>;
  downloadExport(
    cookie: string,
    id: string,
    requestId: string,
  ): Promise<{ format: "csv" | "xlsx"; artifact: Buffer; sha256: string }>;

  confirmImport(
    cookie: string,
    id: string,
    operation: string,
    input: unknown,
  ): Promise<unknown>;
  importReport(cookie: string, id: string): Promise<unknown>;
  rollbackImport(cookie: string, id: string, input: unknown): Promise<unknown>;
  importHistory(cookie: string, after: string | null): Promise<unknown>;
  readOutcome(cookie: string, id: string): Promise<unknown>;
  stageImport(
    cookie: string,
    id: string,
    sha: string,
    options: unknown,
    source: unknown,
  ): Promise<unknown>;
  readStage(
    cookie: string,
    id: string,
    report?: boolean,
  ): Promise<{
    errors_json?: {
      sheet: number;
      row: number;
      column: number;
      field: string;
      code: string;
    }[];
  }>;
  mappingHistory(
    cookie: string,
    id: string,
    sha?: string,
  ): Promise<{ items: unknown[]; version: number }>;
  saveMapping(
    cookie: string,
    id: string,
    sha: string,
    mapping: unknown,
    preview?: boolean,
  ): Promise<unknown>;
  importReceipt(
    cookie: string,
    summary: {
      sha256: string;
      format: string;
      bytes: number;
      expandedBytes: number;
      sheets: number;
      rows: number;
      columns: number;
      cells: number;
    },
  ): Promise<unknown>;
  readImportReceipt(cookie: string, id: string): Promise<unknown>;
  studioMigration(
    cookie: string,
    entity: string,
    operation: string,
    input: unknown,
  ): Promise<unknown>;
  studioGrant(cookie: string, entity: string, input: unknown): Promise<unknown>;
  recordCatalog(
    cookie: string,
    after: string | null,
  ): Promise<{
    items: { entity_id: string; revision: number; name: string }[];
    nextAfter: string | null;
  }>;
  recordRead(
    cookie: string,
    entity: string,
    id: string,
    before: string | null,
  ): Promise<import("./studio-records.mjs").RecordDetail>;
  recordWrite(
    cookie: string,
    entity: string,
    id: string,
    operation: string,
    input: unknown,
  ): Promise<unknown>;
  recordList(
    cookie: string,
    entity: string,
    query: Record<string, string>,
  ): Promise<import("./studio-records.mjs").RecordList>;

  studioRead(
    cookie: string,
    id: string,
    revision: string | null,
  ): Promise<unknown>;
  studioWrite(
    cookie: string,
    id: string,
    action: string,
    input: unknown,
  ): Promise<unknown>;
  auditHistory(
    cookie: string,
    cursor: string | null,
  ): Promise<{
    items: {
      at: string;
      source: string;
      event_id: string;
      actor_subject: string | null;
      action: string;
      target: string | null;
      revision: number | null;
    }[];
    next_cursor: string | null;
  }>;
  context(cookie: string): Promise<InstitutionalContext>;
  selectContext(
    cookie: string,
    campusId: unknown,
  ): Promise<InstitutionalContext>;
  retireContext(cookie: string): Promise<{ ok: boolean }>;
  settings(
    cookie: string,
  ): Promise<Omit<InstitutionalSettings, "actor_subject">>;
  settingsHistory(
    cookie: string,
    before: number,
  ): Promise<InstitutionalSettings[]>;
  updateSettings(
    cookie: string,
    input: unknown,
  ): Promise<InstitutionalSettings>;
  membershipDetails(cookie: string): Promise<MembershipDetail[]>;
  manageMembership(
    cookie: string,
    input: unknown,
  ): Promise<{ ok: boolean; revision: number }>;
  department(cookie: string, id: string): Promise<unknown>;
  organization(cookie: string): Promise<OrganizationTree>;
  mutateOrganization(
    cookie: string,
    kind: string | undefined,
    input: unknown,
  ): Promise<OrganizationRow>;
  consumeRate(key: string): Promise<boolean>;
  revokeProvider(
    receipt: string,
    sid?: string,
    subject?: string,
  ): Promise<void>;
  notices(cookie: string): Promise<unknown>;
  login(
    tenant: string,
    identity: Identity,
    invitation?: string,
  ): Promise<string>;
  me(cookie: string): Promise<Actor>;
  memberships(cookie: string): Promise<unknown>;
  campus(cookie: string, id: string): Promise<unknown>;
  logout(cookie: string): Promise<unknown>;
  suspend(cookie: string, subject: string): Promise<unknown>;
  invite(
    cookie: string,
    subject: string,
    role: string,
  ): Promise<{ token: string }>;
}
export function createSecurityStore(pool: unknown): SecurityStore;
export function authorize(
  actor: Actor,
  permission: string,
  privileged?: boolean,
): void;
export function scopeAllows(
  actor: Actor,
  scope: {
    institutionId: string;
    campusId?: string;
    departmentId?: string;
    recordId?: string;
    field?: string;
  },
  grants: { campus_id: string; department_id?: string }[],
): boolean;
