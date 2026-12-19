import {
  listNotificationDeliveries,
  replayNotificationDelivery,
} from "./notification-outbox.mjs";
import {
  listNotificationTemplates,
  readNotificationTemplate,
  previewNotificationTemplate,
  saveNotificationTemplate,
} from "./notification-templates.mjs";
import {
  notificationPreferences,
  setNotificationPreference,
  previewNotificationAudience,
} from "./notifications.mjs";
import {
  registerWorkflowSla,
  delegateWorkflowTask,
  revokeWorkflowDelegation,
  workflowDeadlineDashboard,
} from "./workflow-deadlines.mjs";
import {
  workflowActionJobs,
  cancelWorkflowAction,
} from "./workflow-actions.mjs";
import {
  startWorkflowRun,
  decideWorkflowTask,
  workflowRunDetail,
  workflowRunList,
  workflowTaskInbox,
} from "./workflow-runs.mjs";
import {
  workflowList,
  workflowTriggers,
  workflowTriggerVersion,
  registerWorkflowTrigger,
  previewWorkflow,
  workflowDetail,
  workflowVersion,
  saveWorkflow,
  publishWorkflow,
} from "./workflows.mjs";
import {
  formulaCatalog,
  formulaHistory,
  publishFormula,
  enqueueFormula,
  formulaJob,
  formulaJobs,
} from "./formula-calculations.mjs";
import {
  importReport,
  rollbackImport,
  importHistory,
} from "./import-reconciliation.mjs";
import {
  enqueueExport,
  exportStatus,
  downloadExport,
  exportCatalog,
} from "./export-jobs.mjs";
import { confirmImport, readOutcome } from "./import-confirm.mjs";
import { stageImport, readStage } from "./import-stages.mjs";
import {
  importReceipt,
  readImportReceipt,
  mappingHistory,
  saveMapping,
} from "./imports.mjs";
import { studioMigration } from "./studio-migrations.mjs";
import { manageGrant } from "./studio-permissions.mjs";
import {
  recordRead,
  recordWrite,
  recordList,
  recordCatalog,
} from "./studio-records.mjs";
import { studioRead, studioWrite } from "./studio.mjs";
import { institutionalAudit } from "./audit.mjs";
import { readContext } from "./context.mjs";
import {
  currentSettings,
  settingsHistory,
  updateSettings,
} from "./settings.mjs";
import { createHash, randomBytes } from "node:crypto";
import { organizationTree, mutateOrganization } from "./organization.mjs";
import {
  membershipDetails,
  manageMembership,
  validSubject,
} from "./memberships.mjs";
export const secret = () => randomBytes(32).toString("base64url");
export const hash = (value) => createHash("sha256").update(value).digest("hex");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class SecurityError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}
const denied = () => new SecurityError(403, "ACCESS_DENIED");
const unauth = () => new SecurityError(401, "UNAUTHENTICATED");
export const validTenant = (value) =>
  typeof value === "string" && uuid.test(value);
const permissions = {
  admin: [
    "membership.read",
    "membership.manage",
    "membership.suspend",
    "invitation.create",
    "campus.read",
    "organization.read",
    "organization.write",
    "settings.write",
    "settings.history",
    "audit.read",
    "studio.manage",
  ],
  designer: ["campus.read"],
  reviewer: ["campus.read"],
  requester: ["campus.read"],
  auditor: ["membership.read", "campus.read", "settings.history", "audit.read"],
};
export function authorize(actor, permission, privileged = false) {
  if (
    !permissions[actor.role]?.includes(permission) ||
    (privileged && !actor.mfa)
  )
    throw denied();
}
export function scopeAllows(actor, scope, grants) {
  if (actor.institutionId !== scope.institutionId) return false;
  if (scope.recordId || scope.field) return false;
  if (actor.role === "admin") return true;
  if (!scope.campusId || scope.recordId || scope.field) return false; // explicit future grants required
  return grants.some(
    (g) =>
      g.campus_id === scope.campusId &&
      (!g.department_id || g.department_id === scope.departmentId),
  );
}
export function createSecurityStore(pool) {
  async function tx(tenant, fn) {
    if (!validTenant(tenant)) throw unauth();
    const c = await pool.connect();
    let discard = false;
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [
        tenant,
      ]);
      // Acquire tenant-wide organization/membership lock before locking actors or sessions.
      await c.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1,80402))",
        [tenant.toLowerCase()],
      );
      const result = await fn(c);
      await c.query("COMMIT");
      return result;
    } catch (e) {
      try {
        await c.query("ROLLBACK");
      } catch {
        discard = true;
      }
      if (e instanceof SecurityError) throw e;
      throw new SecurityError(503, "UNAVAILABLE");
    } finally {
      c.release(discard);
    }
  }
  async function audit(c, tenant, subject, action) {
    await c.query(
      "INSERT INTO aulentis.security_events(institution_id,actor_subject,action) VALUES($1,$2,$3)",
      [tenant, subject, action],
    );
  }
  async function membership(c, tenant, subject) {
    const r = await c.query(
      "SELECT m.role FROM aulentis.memberships m JOIN aulentis.institutions i ON i.id=m.institution_id WHERE m.institution_id=$1 AND m.subject=$2 AND m.active AND i.active FOR SHARE OF m",
      [tenant, subject],
    );
    return r.rows[0];
  }
  async function login(tenant, identity, invitation) {
    return tx(tenant, async (c) => {
      let member = await membership(c, tenant, identity.subject);
      if (invitation) {
        // Initial administrator is pre-created inactive by the separate onboarding operator.
        // Only the verified OIDC subject with MFA and a valid one-use token can activate it.
        const initial =
          identity.mfa && !member
            ? await c.query(
                "UPDATE aulentis.initial_admin_invitations SET used_at=now() WHERE institution_id=$1 AND subject=$2 AND token_hash=$3 AND used_at IS NULL AND expires_at>now() RETURNING subject",
                [tenant, identity.subject, hash(invitation)],
              )
            : { rowCount: 0 };
        if (initial.rowCount) {
          const activated = await c.query(
            "UPDATE aulentis.memberships SET active=true WHERE institution_id=$1 AND subject=$2 AND role='admin' AND NOT active",
            [tenant, identity.subject],
          );
          if (activated.rowCount !== 1) throw denied();
          member = await membership(c, tenant, identity.subject);
          await audit(c, tenant, identity.subject, "invitation.accepted");
          await c.query(
            "INSERT INTO aulentis.security_notices(institution_id,subject,action) VALUES($1,$2,'invitation.accepted')",
            [tenant, identity.subject],
          );
        } else {
          if (
            member ||
            (
              await c.query(
                "SELECT 1 FROM aulentis.memberships WHERE institution_id=$1 AND subject=$2",
                [tenant, identity.subject],
              )
            ).rowCount
          )
            throw denied();
          const r = await c.query(
            "UPDATE aulentis.invitations SET used_at=now() WHERE institution_id=$1 AND token_hash=$2 AND subject=$3 AND used_at IS NULL AND expires_at>now() AND EXISTS(SELECT 1 FROM aulentis.memberships m WHERE m.institution_id=invitations.institution_id AND m.subject=invitations.created_by AND m.active AND m.role='admin') RETURNING role",
            [tenant, hash(invitation), identity.subject],
          );
          if (!r.rowCount) throw denied();
          await c.query(
            "INSERT INTO aulentis.memberships(institution_id,subject,role) VALUES($1,$2,$3)",
            [tenant, identity.subject, r.rows[0].role],
          );
          member = await membership(c, tenant, identity.subject);
          await audit(c, tenant, identity.subject, "invitation.accepted");
          await c.query(
            "INSERT INTO aulentis.security_notices(institution_id,subject,action) VALUES($1,$2,'invitation.accepted')",
            [tenant, identity.subject],
          );
        }
      }
      if (!member) throw denied();
      const token = secret();
      await c.query(
        "INSERT INTO aulentis.sessions(institution_id,token_hash,subject,provider_sid,mfa,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '30 minutes')",
        [tenant, hash(token), identity.subject, identity.sid, identity.mfa],
      );
      await audit(c, tenant, identity.subject, "login");
      return tenant + "." + token;
    });
  }
  async function session(cookie, action) {
    if (
      typeof cookie !== "string" ||
      !/^[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/i.test(cookie)
    )
      throw unauth();
    const [tenant, token] = cookie.split(".");
    return tx(tenant, async (c) => {
      const r = await c.query(
        "SELECT s.subject,s.mfa,m.role,s.provider_sid FROM aulentis.sessions s JOIN aulentis.memberships m ON m.institution_id=s.institution_id AND m.subject=s.subject JOIN aulentis.institutions i ON i.id=s.institution_id WHERE s.institution_id=$1 AND s.token_hash=$2 AND s.revoked_at IS NULL AND s.expires_at>now() AND m.active AND i.active FOR UPDATE OF s,m",
        [tenant, hash(token)],
      );
      if (!r.rowCount) throw unauth();
      const { provider_sid, ...claims } = r.rows[0];
      const actor = { institutionId: tenant, ...claims };
      await c.query("SAVEPOINT security_action");
      try {
        return await action(c, actor, provider_sid, hash(token));
      } catch (e) {
        if (
          e instanceof SecurityError &&
          [400, 403, 404, 409].includes(e.status)
        ) {
          await c.query("ROLLBACK TO SAVEPOINT security_action");
          await audit(
            c,
            tenant,
            actor.subject,
            e.status === 400
              ? "operation.invalid"
              : e.status === 409
                ? "operation.conflict"
                : "denied",
          );
          return {
            denial: e.status,
            code:
              e.status === 404
                ? "NOT_FOUND"
                : e.status === 403
                  ? "ACCESS_DENIED"
                  : e.message,
          };
        }
        throw e;
      }
    }).then((result) => {
      if (result?.denial) throw new SecurityError(result.denial, result.code);
      return result;
    });
  }
  return {
    login,
    listNotificationDeliveries: (cookie) =>
      session(cookie, (c, a) => listNotificationDeliveries(c, a)),
    replayNotificationDelivery: (cookie, id, input) =>
      session(cookie, (c, a, _sid, binding) =>
        replayNotificationDelivery(c, a, binding, id, input),
      ),
    listNotificationTemplates: (cookie) =>
      session(cookie, (c, a) => listNotificationTemplates(c, a)),
    readNotificationTemplate: (cookie, input) =>
      session(cookie, (c, a) => readNotificationTemplate(c, a, input)),
    previewNotificationTemplate: (cookie, input) =>
      session(cookie, (c, a) => previewNotificationTemplate(c, a, input)),
    saveNotificationTemplate: (cookie, input) =>
      session(cookie, (c, a, _sid, binding) =>
        saveNotificationTemplate(c, a, binding, input),
      ),
    notificationPreferences: (cookie) =>
      session(cookie, (c, a) => notificationPreferences(c, a)),
    setNotificationPreference: (cookie, input) =>
      session(cookie, (c, a, _sid, binding) =>
        setNotificationPreference(c, a, binding, input),
      ),
    previewNotificationAudience: (cookie, input) =>
      session(cookie, (c, a) => previewNotificationAudience(c, a, input)),
    startWorkflowRun: (cookie, id, input) =>
      session(cookie, (c, a, _sid, binding) =>
        startWorkflowRun(c, a, binding, id, input),
      ),
    decideWorkflowTask: (cookie, id, input) =>
      session(cookie, (c, a, _sid, binding) =>
        decideWorkflowTask(c, a, binding, id, input),
      ),
    workflowRunDetail: (cookie, id) =>
      session(cookie, (c, a) => workflowRunDetail(c, a, id)),
    workflowRunList: (cookie) =>
      session(cookie, (c, a) => workflowRunList(c, a)),
    workflowDeadlineDashboard: (cookie) =>
      session(cookie, (c, a) => workflowDeadlineDashboard(c, a)),
    registerWorkflowSla: (cookie, input) =>
      session(cookie, (c, a, _sid, binding) =>
        registerWorkflowSla(c, a, binding, input),
      ),
    delegateWorkflowTask: (cookie, id, input) =>
      session(cookie, (c, a, _sid, binding) =>
        delegateWorkflowTask(c, a, binding, id, input),
      ),
    revokeWorkflowDelegation: (cookie, id, input) =>
      session(cookie, (c, a, _sid, binding) =>
        revokeWorkflowDelegation(c, a, binding, id, input),
      ),
    workflowActionJobs: (cookie) =>
      session(cookie, (c, a) => workflowActionJobs(c, a)),
    cancelWorkflowAction: (cookie, id, input) =>
      session(cookie, (c, a, _sid, binding) =>
        cancelWorkflowAction(c, a, binding, id, input),
      ),
    workflowTaskInbox: (cookie) =>
      session(cookie, (c, a) => workflowTaskInbox(c, a)),
    workflowTriggers: (cookie, id) =>
      session(cookie, (c, a) => workflowTriggers(c, a, id)),
    workflowTriggerVersion: (cookie, id, trigger, rev) =>
      session(cookie, (c, a) => workflowTriggerVersion(c, a, id, trigger, rev)),
    registerWorkflowTrigger: (cookie, id, trigger, input) =>
      session(cookie, (c, a, _sid, binding) =>
        registerWorkflowTrigger(c, a, binding, id, trigger, input),
      ),
    previewWorkflow: (cookie, id, input) =>
      session(cookie, (c, a) => previewWorkflow(c, a, id, input)),
    workflowList: (cookie) => session(cookie, (c, a) => workflowList(c, a)),
    workflowDetail: (cookie, id) =>
      session(cookie, (c, a) => workflowDetail(c, a, id)),
    workflowVersion: (cookie, id, rev) =>
      session(cookie, (c, a) => workflowVersion(c, a, id, rev)),
    saveWorkflow: (cookie, id, input) =>
      session(cookie, (c, a, _sid, binding) =>
        saveWorkflow(c, a, binding, id, input),
      ),
    publishWorkflow: (cookie, id, input) =>
      session(cookie, (c, a, _sid, binding) =>
        publishWorkflow(c, a, binding, id, input),
      ),
    formulaCatalog: (cookie, entity) =>
      session(cookie, (c, a) => formulaCatalog(c, a, entity)),
    formulaHistory: (cookie, entity) =>
      session(cookie, (c, a) => formulaHistory(c, a, entity)),
    publishFormula: (cookie, entity, input) =>
      session(cookie, (c, a, _sid, binding) =>
        publishFormula(c, a, binding, entity, input),
      ),
    enqueueFormula: (cookie, input) =>
      session(cookie, (c, a, _sid, binding) =>
        enqueueFormula(c, a, binding, input),
      ),
    formulaJobs: (cookie) => session(cookie, (c, a) => formulaJobs(c, a)),
    formulaJob: (cookie, id, record = null) =>
      session(cookie, (c, a) => formulaJob(c, a, id, record)),
    exportCatalog: (cookie, selected) =>
      session(cookie, (c, a) => exportCatalog(c, a, selected)),
    enqueueExport: (cookie, input) =>
      session(cookie, (c, a, _sid, binding) =>
        enqueueExport(c, a, binding, input),
      ),
    exportStatus: (cookie, id) =>
      session(cookie, (c, a, _sid, binding) => exportStatus(c, a, binding, id)),
    downloadExport: (cookie, id, requestId) =>
      session(cookie, (c, a, _sid, binding) =>
        downloadExport(c, a, binding, id, requestId),
      ),
    confirmImport: (cookie, id, operation, input) =>
      session(cookie, (c, a) => confirmImport(c, a, id, operation, input)),
    importReport: (cookie, id) =>
      session(cookie, (c, a) => importReport(c, a, id)),
    rollbackImport: (cookie, id, input) =>
      session(cookie, (c, a) => rollbackImport(c, a, id, input)),
    importHistory: (cookie, after) =>
      session(cookie, (c, a) => importHistory(c, a, after)),
    readOutcome: (cookie, id) =>
      session(cookie, (c, a) => readOutcome(c, a, id)),
    stageImport: (cookie, id, sha, options, source) =>
      session(cookie, (c, a) => stageImport(c, a, id, sha, options, source)),
    readStage: (cookie, id, report = false) =>
      session(cookie, (c, a) => readStage(c, a, id, report)),
    mappingHistory: (cookie, id, sha) =>
      session(cookie, (c, a) => mappingHistory(c, a, id, sha)),
    saveMapping: (cookie, id, sha, mapping, preview = false) =>
      session(cookie, (c, a) => saveMapping(c, a, id, sha, mapping, preview)),
    importReceipt: (cookie, summary) =>
      session(cookie, (c, a) => importReceipt(c, a, summary)),
    readImportReceipt: (cookie, id) =>
      session(cookie, (c, a) => readImportReceipt(c, a, id)),
    studioMigration: (cookie, entity, operation, input) =>
      session(cookie, (c, a) =>
        studioMigration(c, a, entity, operation, input),
      ),
    studioGrant: (cookie, entity, input) =>
      session(cookie, (c, a) => manageGrant(c, a, entity, input)),
    recordCatalog: (cookie, after) =>
      session(cookie, (c, a) => recordCatalog(c, a, after)),
    recordRead: (cookie, entity, id, before) =>
      session(cookie, (c, a) => recordRead(c, a, entity, id, before)),
    recordWrite: (cookie, entity, id, operation, input) =>
      session(cookie, (c, a) =>
        recordWrite(c, a, entity, id, operation, input),
      ),
    recordList: (cookie, entity, query) =>
      session(cookie, (c, a) => recordList(c, a, entity, query)),
    studioRead: (cookie, id, revision) =>
      session(cookie, (c, a) => studioRead(c, a, id, revision)),
    studioWrite: (cookie, id, action, input) =>
      session(cookie, (c, a) => studioWrite(c, a, id, action, input)),
    auditHistory: (cookie, cursor) =>
      session(cookie, (c, a) => institutionalAudit(c, a, cursor)),
    context: (cookie) =>
      session(cookie, (c, a, _, tokenHash) => readContext(c, a, tokenHash)),
    selectContext: (cookie, campusId) =>
      session(cookie, (c, a, _, tokenHash) =>
        readContext(c, a, tokenHash, campusId),
      ),
    retireContext: (cookie) =>
      session(cookie, async (c, a, _, tokenHash) => {
        await c.query(
          "UPDATE aulentis.sessions SET revoked_at=now() WHERE institution_id=$1 AND token_hash=$2 AND revoked_at IS NULL",
          [a.institutionId, tokenHash],
        );
        await audit(c, a.institutionId, a.subject, "context.retired");
        return { ok: true };
      }),
    settings: (cookie) =>
      session(cookie, async (c, a) => {
        const { actor_subject, ...config } = await currentSettings(c, a);
        return config;
      }),
    settingsHistory: (cookie, before) =>
      session(cookie, (c, a) => settingsHistory(c, a, before)),
    updateSettings: (cookie, input) =>
      session(cookie, (c, a) => updateSettings(c, a, input)),
    membershipDetails: (cookie) => session(cookie, membershipDetails),
    manageMembership: (cookie, input) =>
      session(cookie, (c, a) => manageMembership(c, a, input)),
    organization: (cookie) => session(cookie, organizationTree),
    mutateOrganization: (cookie, kind, input) =>
      session(cookie, (c, a) => mutateOrganization(c, a, kind, input)),
    consumeRate: async (key) => {
      const r = await pool.query(
        "SELECT aulentis.consume_security_rate($1) AS allowed",
        [key],
      );
      return r.rows[0].allowed;
    },
    revokeProvider: async (receipt, sid, subject) => {
      await pool.query("SELECT aulentis.consume_provider_logout($1,$2,$3)", [
        receipt,
        sid ?? null,
        subject ?? null,
      ]);
    },
    notices: (cookie) =>
      session(
        cookie,
        async (c, a) =>
          (
            await c.query(
              "SELECT id,action,created_at FROM aulentis.security_notices WHERE institution_id=$1 AND subject=$2 ORDER BY created_at DESC LIMIT 100",
              [a.institutionId, a.subject],
            )
          ).rows,
      ),
    me: (cookie) => session(cookie, async (_, a) => a),
    memberships: (cookie) =>
      session(cookie, async (c, a) => {
        authorize(a, "membership.read");
        return (
          await c.query(
            "SELECT subject,role,active FROM aulentis.memberships WHERE institution_id=$1 ORDER BY subject LIMIT 100",
            [a.institutionId],
          )
        ).rows;
      }),
    department: (cookie, id) =>
      session(cookie, async (c, a) => {
        authorize(a, "campus.read");
        if (!validTenant(id)) throw new SecurityError(404, "NOT_FOUND");
        const row = (
          await c.query(
            "SELECT d.id,d.name,d.campus_id FROM aulentis.departments d JOIN aulentis.campuses c ON c.institution_id=d.institution_id AND c.id=d.campus_id WHERE d.institution_id=$1 AND d.id=$2 AND d.active AND c.active",
            [a.institutionId, id],
          )
        ).rows[0];
        const grants = (
          await c.query(
            "SELECT campus_id,department_id FROM aulentis.scope_grants WHERE institution_id=$1 AND subject=$2",
            [a.institutionId, a.subject],
          )
        ).rows;
        if (
          !row ||
          !scopeAllows(
            a,
            {
              institutionId: a.institutionId,
              campusId: row.campus_id,
              departmentId: row.id,
            },
            grants,
          )
        )
          throw new SecurityError(404, "NOT_FOUND");
        return row;
      }),
    campus: (cookie, id) =>
      session(cookie, async (c, a) => {
        authorize(a, "campus.read");
        const grants = (
          await c.query(
            "SELECT campus_id,department_id FROM aulentis.scope_grants WHERE institution_id=$1 AND subject=$2",
            [a.institutionId, a.subject],
          )
        ).rows;
        if (
          !validTenant(id) ||
          !scopeAllows(
            a,
            { institutionId: a.institutionId, campusId: id },
            grants,
          )
        )
          throw new SecurityError(404, "NOT_FOUND");
        const r = await c.query(
          "SELECT id,name FROM aulentis.campuses WHERE institution_id=$1 AND id=$2 AND active",
          [a.institutionId, id],
        );
        if (!r.rowCount) throw new SecurityError(404, "NOT_FOUND");
        return r.rows[0];
      }),
    logout: (cookie) =>
      session(cookie, async (c, a, sid) => {
        await c.query("SELECT aulentis.revoke_provider_session($1)", [sid]);
        await c.query(
          "UPDATE aulentis.sessions SET revoked_at=now() WHERE institution_id=$1 AND subject=$2 AND revoked_at IS NULL",
          [a.institutionId, a.subject],
        );
        await audit(c, a.institutionId, a.subject, "logout");
        return { ok: true };
      }),
    suspend: (cookie, subject) =>
      session(cookie, (c, a) =>
        manageMembership(
          c,
          a,
          { subject, action: "suspend" },
          { legacy: true },
        ),
      ),
    invite: (cookie, subject, role) =>
      session(cookie, async (c, a) => {
        authorize(a, "invitation.create", true);
        if (
          !validSubject(subject) ||
          !["designer", "reviewer", "requester", "auditor"].includes(role)
        )
          throw new SecurityError(400, "INVALID_INPUT");
        const token = secret();
        await c.query(
          "INSERT INTO aulentis.invitations(institution_id,token_hash,subject,role,created_by,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '24 hours')",
          [a.institutionId, hash(token), subject, role, a.subject],
        );
        await audit(c, a.institutionId, a.subject, "invitation.created");
        return { token };
      }),
  };
}
