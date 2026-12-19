import {
  renderTemplateIndex,
  renderTemplateEditor,
} from "./notification-template-ui.mjs";
import { renderNotificationPreferences } from "./notification-ui.mjs";
import { renderWorkflowDeadlines } from "./workflow-deadline-ui.mjs";
import { renderFlowJobs } from "./workflow-action-ui.mjs";
import {
  renderFlowRuns,
  renderFlowTasks,
  renderFlowRun,
} from "./workflow-run-ui.mjs";
import {
  renderWorkflowTriggers,
  renderWorkflowPreview,
} from "./workflow-simulation-ui.mjs";
import { randomUUID } from "node:crypto";
import {
  renderWorkflowList,
  renderWorkflowEditor,
  renderWorkflowVersion,
  workflowScriptHash,
} from "./workflow-ui.mjs";
import {
  renderFormulaLanding,
  renderFormulaCatalog,
  renderFormulaJob,
  renderFormulaJobs,
} from "./formula-ui.mjs";
import { renderExports, renderExportJob } from "./export-ui.mjs";
import { stageOptions, savedMapping, prepareStage } from "./import-staging.mjs";
import { analyzeWorkbook, parseMapping } from "./import-mapping.mjs";
import { renderImports, importScriptHash } from "./import-ui.mjs";
import { importFormat, quarantineImport } from "./import-ingest.mjs";
import {
  renderRecordDetail,
  renderRecordList,
  renderRecordCatalog,
} from "./studio-record-ui.mjs";
import {
  institutionStyleHash,
  institutionalShell as renderInstitutionalShell,
} from "./institution-shell.mjs";
import {
  contextField,
  copy,
  documentLanguage,
  escape,
  renderDashboard,
  renderOrganizationEditor,
} from "./admin.mjs";
import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  secret,
  hash,
  validTenant,
  SecurityError,
  authorize,
} from "@aulentis/database/security/store.mjs";
/** @typedef {import("@aulentis/database/security/store.mjs").SecurityStore} Store */
/** @typedef {import("node:http").IncomingMessage} Req */
/** @typedef {import("node:http").ServerResponse} Res */
/** @typedef {{issuer:string,clientId:string,origin:string,synthetic?:boolean}} Settings */
const bad = () => new SecurityError(400, "INVALID_REQUEST");
const unauthorized = () => new SecurityError(401, "UNAUTHENTICATED");
/** @param {Settings} settings */
export function createProvider(settings) {
  const issuer = new URL(settings.issuer);
  const origin = new URL(settings.origin);
  const safe = (/** @type {URL} */ url) =>
    url.protocol === "https:" ||
    (settings.synthetic === true &&
      url.protocol === "http:" &&
      ["127.0.0.1", "localhost"].includes(url.hostname));
  if (
    !safe(issuer) ||
    !safe(origin) ||
    origin.origin !== settings.origin ||
    issuer.search ||
    issuer.hash ||
    issuer.username ||
    issuer.password ||
    issuer.href.endsWith("/") ||
    !settings.clientId
  )
    throw new Error("Invalid OIDC configuration");
  const endpoint = issuer.href + "/protocol/openid-connect";
  const jwks = createRemoteJWKSet(new URL(endpoint + "/certs"), {
    timeoutDuration: 3000,
  });
  const redirectUri = settings.origin + "/auth/callback";
  return {
    /** @param {{state:string,nonce:string,challenge:string,mfa?:boolean}} attempt */
    start(attempt) {
      const url = new URL(endpoint + "/auth");
      url.search = new URLSearchParams({
        client_id: settings.clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid",
        state: attempt.state,
        nonce: attempt.nonce,
        code_challenge: attempt.challenge,
        code_challenge_method: "S256",
        prompt: "login",
        acr_values: attempt.mfa ? "2" : "1",
      }).toString();
      if (attempt.mfa)
        url.searchParams.set(
          "claims",
          JSON.stringify({
            id_token: { acr: { essential: true, values: ["2"] } },
          }),
        );
      return url.href;
    },
    /** @param {string} token @param {string} nonce */
    async verify(token, nonce) {
      try {
        const { payload } = await jwtVerify(token, jwks, {
          issuer: settings.issuer,
          audience: settings.clientId,
          algorithms: ["RS256"],
          requiredClaims: ["sub", "exp", "iat", "nonce", "sid"],
          maxTokenAge: "5m",
          clockTolerance: 5,
        });
        if (
          payload.nonce !== nonce ||
          typeof payload.sub !== "string" ||
          !payload.sub ||
          payload.sub.length > 200 ||
          typeof payload.sid !== "string" ||
          !payload.sid ||
          payload.sid.length > 200 ||
          (Array.isArray(payload.aud) &&
            payload.aud.length > 1 &&
            payload.azp !== settings.clientId)
        )
          throw unauthorized();
        // Only provider-configured ACR level 2 qualifies; no client-supplied role or MFA.
        return {
          subject: payload.sub,
          sid: payload.sid,
          mfa: payload.acr === "2",
        };
      } catch {
        throw unauthorized();
      }
    },
    /** @param {string} code @param {string} verifier @param {string} nonce */
    async exchange(code, verifier, nonce) {
      const response = await fetch(endpoint + "/token", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: settings.clientId,
          redirect_uri: redirectUri,
          code,
          code_verifier: verifier,
        }),
      });
      if (!response.ok) throw unauthorized();
      const data = await response.json();
      if (typeof data.id_token !== "string") throw unauthorized();
      return this.verify(data.id_token, nonce);
    },
    /** @param {string} token */
    async verifyLogout(token) {
      try {
        const { payload } = await jwtVerify(token, jwks, {
          issuer: settings.issuer,
          audience: settings.clientId,
          algorithms: ["RS256"],
          requiredClaims: ["iat", "jti", "events"],
          maxTokenAge: "5m",
          clockTolerance: 5,
        });
        const events = payload.events;
        const event =
          events && typeof events === "object"
            ? /** @type {Record<string,unknown>} */ (events)[
                "http://schemas.openid.net/event/backchannel-logout"
              ]
            : undefined;
        if (
          payload.nonce !== undefined ||
          typeof payload.jti !== "string" ||
          !payload.jti ||
          payload.jti.length > 200 ||
          !(
            (typeof payload.sid === "string" &&
              payload.sid.length > 0 &&
              payload.sid.length <= 200) ||
            (typeof payload.sub === "string" &&
              payload.sub.length > 0 &&
              payload.sub.length <= 200)
          ) ||
          !events ||
          typeof events !== "object" ||
          !event ||
          typeof event !== "object" ||
          Array.isArray(event)
        )
          throw unauthorized();
        return {
          receipt: hash(
            JSON.stringify([settings.issuer, settings.clientId, payload.jti]),
          ),
          sid:
            typeof payload.sid === "string" && payload.sid.length <= 200
              ? payload.sid
              : undefined,
          subject:
            typeof payload.sub === "string" && payload.sub.length <= 200
              ? payload.sub
              : undefined,
        };
      } catch {
        throw unauthorized();
      }
    },
    logout() {
      const url = new URL(endpoint + "/logout");
      url.search = new URLSearchParams({
        client_id: settings.clientId,
        post_logout_redirect_uri: settings.origin + "/auth",
      }).toString();
      return url.href;
    },
  };
}
/** @param {Req} req @param {string} name */
function cookie(req, name) {
  const matches = (req.headers.cookie ?? "")
    .split(";")
    .map((v) => v.trim())
    .filter((v) => v.startsWith(name + "="));
  return matches.length === 1 ? matches[0].slice(name.length + 1) : "";
}
/** @param {Req} req */
async function body(req, maxBytes = 4096) {
  const type = req.headers["content-type"]?.split(";")[0];
  if (
    type !== "application/json" &&
    type !== "application/x-www-form-urlencoded"
  )
    throw bad();
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new SecurityError(413, "TOO_LARGE");
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  try {
    const data =
      type === "application/json"
        ? JSON.parse(raw)
        : Object.fromEntries(new URLSearchParams(raw));
    if (!data || typeof data !== "object" || Array.isArray(data)) throw bad();
    return data;
  } catch {
    throw bad();
  }
}
/** @param {unknown} value @param {number} max */
function bounded(value, max) {
  if (typeof value !== "string" || !value.length || value.length > max)
    throw bad();
  return value;
}
/** @param {import("@aulentis/database/security/store.mjs").OrganizationTree} tree @param {string} editor @param {string} locale */
function renderOrganization(tree, editor, locale) {
  const t = (/** @type {string} */ es, /** @type {string} */ en) =>
    copy(locale, es, en);
  /** @param {import("@aulentis/database/security/store.mjs").OrganizationRow} row */
  const label = (row) =>
    escape(row.name) +
    (row.active
      ? t(" (activo)", " (active)")
      : t(" (inactivo)", " (inactive)"));
  /** @param {string} content */
  const list = (content) =>
    content
      ? "<ul>" + content + "</ul>"
      : `<p>${t("Sin elementos.", "No items.")}</p>`;
  /** @param {import("@aulentis/database/security/store.mjs").OrganizationRow} dept @returns {string} */
  const department = (dept) => {
    const building = dept.building_id
      ? t(" · Edificio: ", " · Building: ") +
        escape(
          tree.buildings.find((b) => b.id === dept.building_id)?.name ?? "",
        )
      : "";
    const positions = tree.positions
      .filter((p) => p.department_id === dept.id)
      .map((p) => `<li>${t("Puesto: ", "Position: ")}${label(p)}</li>`)
      .join("");
    const children = tree.departments
      .filter((d) => d.parent_id === dept.id)
      .map(department)
      .join("");
    return `<li>${label(dept)}${building}${list(positions)}${list(children)}</li>`;
  };
  const campuses = tree.campuses
    .map((c) => {
      const buildings = tree.buildings
        .filter((b) => b.campus_id === c.id)
        .map((b) => `<li>${label(b)}</li>`)
        .join("");
      const departments = tree.departments
        .filter((d) => d.campus_id === c.id && !d.parent_id)
        .map(department)
        .join("");
      return `<li><strong>Campus: ${label(c)}</strong><h2>${t("Edificios", "Buildings")}</h2>${list(buildings)}<h2>${t("Departamentos y puestos", "Departments and positions")}</h2>${list(departments)}</li>`;
    })
    .join("");
  const title = t("Organigrama institucional", "Institutional organization");
  const back = t("Volver a sesión", "Back to session");
  const notice = t(
    "Consulta administrativa. Las unidades inactivas conservan su historial.",
    "Administrative view. Inactive units retain their history.",
  );
  return `<!doctype html><html lang="${documentLanguage(locale)}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><main><h1>${title}</h1><p><a href="/auth">${back}</a></p><p>${notice}</p>${list(campuses)}${editor}</main></html>`;
}
/** @param {import("@aulentis/database/security/store.mjs").MembershipDetail[]} members @param {string} binding @param {string} locale */
function renderMemberships(members, binding, locale) {
  const t = (/** @type {string} */ es, /** @type {string} */ en) =>
    copy(locale, es, en);
  const roles = ["admin", "designer", "reviewer", "requester", "auditor"];
  const options = roles.map(
    (role) => `<option value="${role}">${role}</option>`,
  );
  const roleOptions = options.join("");
  const inviteOptions = options.slice(1).join("");
  const roleLabel = t("Rol", "Role");
  const newRoleLabel = t("Nuevo rol", "New role");
  const campusLabel = t("Campus UUID", "Campus UUID");
  const departmentLabel = t(
    "Departamento UUID (opcional)",
    "Department UUID (optional)",
  );
  const scopesFields = `<label>${campusLabel} <input name="campus_id" required></label><label>${departmentLabel} <input name="department_id"></label>`;
  const sections = members
    .map((m) => {
      const hidden = `<input type="hidden" name="subject" value="${escape(m.subject)}"><input type="hidden" name="revision" value="${m.revision}">`;
      /** @param {string} action @param {string} fields @param {string} caption */
      const form = (action, fields, caption) =>
        `<form method="post" action="/auth/memberships/manage">${contextField(binding)}${hidden}<input type="hidden" name="action" value="${action}">${fields}<button>${caption}</button></form>`;
      const state = m.active
        ? t("Activo", "Active")
        : t("Inactivo", "Inactive");
      const revision = t("Revisión", "Revision");
      const scopes = m.scopes
        .map((g) => {
          const department = g.department_id
            ? t(" / Departamento ", " / Department ") + escape(g.department_id)
            : "";
          return `<li>Campus ${escape(g.campus_id)}${department}</li>`;
        })
        .join("");
      const statusActions = m.active
        ? form(
            "role",
            `<label>${newRoleLabel} <select name="role">${roleOptions}</select></label>`,
            t("Cambiar rol", "Change role"),
          ) + form("suspend", "", t("Suspender", "Suspend"))
        : form("reactivate", "", t("Reactivar", "Reactivate"));
      const scopeActions =
        m.active && m.role !== "admin"
          ? form("grant", scopesFields, t("Otorgar ámbito", "Grant scope")) +
            form("revoke", scopesFields, t("Retirar ámbito", "Revoke scope"))
          : "";
      return `<section><h3>${escape(m.subject)}</h3><p>${roleLabel}: ${escape(m.role)} · ${state} · ${revision} ${m.revision}</p><ul>${scopes}</ul>${statusActions}${scopeActions}</section>`;
    })
    .join("");
  const title = t("Miembros institucionales", "Institutional members");
  const back = t("Volver a sesión", "Back to session");
  const notice = t(
    "Requiere administrador con MFA. Los cambios revocan sesiones y no restauran ámbitos anteriores.",
    "Administrator with MFA required. Changes revoke sessions and do not restore previous scopes.",
  );
  const invite = t("Invitar miembro", "Invite member");
  const identity = t("Identidad OIDC", "OIDC identity");
  const generate = t("Generar invitación", "Generate invitation");
  const membersLabel = t("Miembros", "Members");
  return `<!doctype html><html lang="${documentLanguage(locale)}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><main><h1>${title}</h1><p><a href="/auth">${back}</a></p><p>${notice}</p><h2>${invite}</h2><form method="post" action="/auth/memberships/invite">${contextField(binding)}<label>${identity} <input name="subject" maxlength="200" required></label><label>${roleLabel} <select name="role">${inviteOptions}</select></label><button>${generate}</button></form><h2>${membersLabel}</h2>${sections}</main></html>`;
}
/** @param {Omit<import("@aulentis/database/security/store.mjs").InstitutionalSettings,"actor_subject">} config @param {boolean} editable @param {string} binding */
function renderSettings(config, editable, binding) {
  /** @param {string} value */
  const escape = (value) =>
    value.replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c] ?? "",
    );
  /** @param {string} name @param {string} label @param {string} value */
  const field = (name, label, value) =>
    "<p><label>" +
    label +
    ' <input name="' +
    name +
    '" value="' +
    escape(value) +
    '"' +
    (editable ? "" : " readonly") +
    " required></label></p>";
  const english = config.locale === "en-US";
  /** @param {string} es @param {string} en */
  const t = (es, en) => (english ? en : es);
  return (
    '<!doctype html><html lang="' +
    escape(config.locale) +
    '"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    escape(config.brand_name) +
    " · " +
    t("Preferencias", "Settings") +
    "</title><main><h1>" +
    escape(config.brand_name) +
    '</h1><svg width="96" height="24" viewBox="0 0 96 24" aria-hidden="true"><rect width="48" height="24" fill="' +
    escape(config.primary_color) +
    '"/><rect x="48" width="48" height="24" fill="' +
    escape(config.secondary_color) +
    '"/></svg><p><a href="/auth">' +
    t("Volver a sesión", "Back to session") +
    "</a></p><h2>" +
    t("Preferencias institucionales", "Institutional settings") +
    "</h2><p>" +
    t("Versión", "Version") +
    " " +
    config.version +
    '</p><form method="post" action="/auth/settings"><input type="hidden" name="version" value="' +
    config.version +
    '">' +
    contextField(binding) +
    field("brand_name", t("Marca", "Brand"), config.brand_name) +
    field(
      "primary_color",
      t("Color primario hexadecimal", "Primary hex color"),
      config.primary_color,
    ) +
    field(
      "secondary_color",
      t("Color secundario hexadecimal", "Secondary hex color"),
      config.secondary_color,
    ) +
    field(
      "locale",
      t("Idioma (es-MX / en-US)", "Locale (es-MX / en-US)"),
      config.locale,
    ) +
    field(
      "currency",
      t("Moneda (MXN / USD)", "Currency (MXN / USD)"),
      config.currency,
    ) +
    field("timezone", t("Zona IANA", "IANA time zone"), config.timezone) +
    field(
      "campus_label",
      t("Nombre de campus", "Campus label"),
      config.campus_label,
    ) +
    field(
      "department_label",
      t("Nombre de departamento", "Department label"),
      config.department_label,
    ) +
    field(
      "week_start",
      t(
        "Inicio de semana (1 lunes, 7 domingo)",
        "Week start (1 Monday, 7 Sunday)",
      ),
      String(config.week_start),
    ) +
    field(
      "holidays",
      t(
        "Días inhábiles (JSON YYYY-MM-DD)",
        "Non-working dates (JSON YYYY-MM-DD)",
      ),
      JSON.stringify(config.holidays),
    ) +
    (editable
      ? "<button>" +
        t("Guardar nueva versión", "Save new version") +
        "</button>"
      : "<p>" + t("Solo lectura.", "Read only.") + "</p>") +
    "</form></main></html>"
  );
}
/** @param {Settings} settings @param {Store} store @param {ReturnType<typeof createProvider>} [provider] */
export function securityHandler(
  settings,
  store,
  provider = createProvider(settings),
) {
  /** @param {string} content @param {import("@aulentis/database/security/store.mjs").InstitutionalContext} context @param {string} current @param {string} [query] @param {string} [locale] */
  const institutionalShell = (
    content,
    context,
    current,
    query = "",
    locale = "es-MX",
  ) =>
    renderInstitutionalShell(
      content,
      context,
      current,
      query,
      locale,
      settings.synthetic === true,
    );
  const attemptName = settings.synthetic ? "aul-attempt" : "__Host-aul-attempt";
  const sessionName = settings.synthetic ? "aul-session" : "__Host-aul-session";
  const ttl = 300000;
  /** @type {Map<string,{tenant:string,invitation?:string,state:string,nonce:string,verifier:string,expires:number,mfa?:boolean,switchSubject?:string,switchBinding?:string}>} */
  const attempts = new Map();
  /** @param {string} name @param {string} value @param {number} age */
  const setCookie = (name, value, age) =>
    name +
    "=" +
    value +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
    age +
    (settings.synthetic ? "" : "; Secure");
  /** @param {Req} req @param {Res} res @param {string} requestId */
  return async (req, res, requestId) => {
    let url;
    try {
      url = new URL(req.url ?? "/", settings.origin);
    } catch {
      return false;
    }
    if (
      !url.pathname.startsWith("/auth") &&
      !url.pathname.startsWith("/api/v1/")
    )
      return false;
    const headers = {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "content-security-policy": `default-src 'none'; style-src ${institutionStyleHash}; connect-src 'self'; form-action 'self' ${new URL(settings.issuer).origin}; frame-ancestors 'none'; base-uri 'none'`,
      "x-request-id": requestId,
    };
    /** @param {number} status @param {unknown} value @param {Record<string,string|string[]>} [extra] */
    const send = (status, value, extra = {}) => {
      res.writeHead(status, {
        ...headers,
        "content-type": "application/json; charset=utf-8",
        ...extra,
      });
      res.end(JSON.stringify(value));
    };
    /** @param {string} location @param {string[]} cookies */
    const redirect = (location, cookies) => {
      res.writeHead(303, { ...headers, location, "set-cookie": cookies });
      res.end();
    };
    try {
      const now = Date.now();
      for (const [k, v] of attempts) if (v.expires <= now) attempts.delete(k);
      const key =
        (url.pathname === "/auth/backchannel-logout"
          ? "backchannel:"
          : "client:") + (req.socket.remoteAddress ?? "unknown");
      if (
        !(await store.consumeRate(hash(JSON.stringify([settings.origin, key]))))
      )
        throw new SecurityError(429, "RATE_LIMITED");
      if (
        req.method === "POST" &&
        url.pathname !== "/auth/backchannel-logout" &&
        req.headers.origin !== settings.origin
      )
        throw new SecurityError(403, "ACCESS_DENIED");
      if (
        req.method === "POST" &&
        url.pathname === "/auth/backchannel-logout"
      ) {
        const data = await body(req);
        const identity = await provider.verifyLogout(
          bounded(data.logout_token, 4000),
        );
        await store.revokeProvider(
          identity.receipt,
          identity.sid,
          identity.subject,
        );
        send(200, { ok: true });
        return true;
      }
      if (req.method === "GET" && url.pathname === "/auth") {
        let authenticated = false;
        const current = cookie(req, sessionName);
        if (current) {
          try {
            await store.me(current);
            authenticated = true;
          } catch (e) {
            if (!(e instanceof SecurityError) || e.status !== 401) throw e;
          }
        }
        res.writeHead(200, {
          ...headers,
          // Same-origin form submissions must carry Origin; never send referrers to IdP.
          "referrer-policy": "same-origin",
          "content-type": "text/html; charset=utf-8",
        });
        res.end(
          authenticated
            ? '<!doctype html><html lang="es"><meta charset="utf-8"><title>AULENTIS · Sesión</title><h1>Sesión activa</h1><p><a href="/api/v1/me">Mi identidad</a> · <a href="/auth/context">Panel institucional</a> · <a href="/api/v1/security-notices">Avisos de seguridad</a></p><form method="post" action="/auth/logout"><button>Cerrar sesión</button></form></html>'
            : '<!doctype html><html lang="es"><meta charset="utf-8"><title>AULENTIS · Acceso</title><h1>Acceso institucional</h1><form method="post" action="/auth/login"><label>Institución (UUID) <input name="tenant" required></label><label>Invitación (opcional) <input name="invitation" autocomplete="off"></label><label><input type="checkbox" name="mfa" value="true"> Acceso privilegiado (MFA)</label><button>Ingresar con el proveedor</button></form><p>Para recuperar acceso, inicia sesión y usa la recuperación del proveedor. Si la cuenta existe, el proveedor procesa la solicitud.</p></html>',
        );
        return true;
      }
      if (
        req.method === "POST" &&
        ["/auth/login", "/auth/context/switch"].includes(url.pathname)
      ) {
        const data = await body(req);
        if (!validTenant(data.tenant) || attempts.size >= 1000) throw bad();
        const switching = url.pathname === "/auth/context/switch";
        const source = cookie(req, sessionName);
        const switchActor = switching ? await store.me(source) : undefined;
        if (
          switching &&
          (data.context_binding !== hash(source) ||
            data.invitation ||
            Object.keys(data).some(
              (k) => !["tenant", "mfa", "context_binding"].includes(k),
            ))
        )
          throw bad();
        const invitation = data.invitation
          ? bounded(data.invitation, 43)
          : undefined;
        const id = secret(),
          state = secret(),
          nonce = secret(),
          verifier = secret();
        attempts.set(id, {
          tenant: data.tenant,
          invitation,
          state,
          nonce,
          verifier,
          mfa: data.mfa === true || data.mfa === "true",
          expires: now + ttl,
          switchSubject: switchActor?.subject,
          switchBinding: switching ? hash(source) : undefined,
        });
        redirect(
          provider.start({
            state,
            nonce,
            mfa: data.mfa === true || data.mfa === "true",
            challenge: createHash("sha256")
              .update(verifier)
              .digest("base64url"),
          }),
          [setCookie(attemptName, id, 300)],
        );
        return true;
      }
      if (req.method === "GET" && url.pathname === "/auth/callback") {
        const id = cookie(req, attemptName),
          attempt = attempts.get(id);
        attempts.delete(id);
        if (
          !attempt ||
          attempt.expires <= now ||
          url.searchParams.getAll("state").length !== 1 ||
          url.searchParams.get("state") !== attempt.state ||
          url.searchParams.getAll("code").length !== 1 ||
          url.searchParams.has("error")
        )
          throw unauthorized();
        const identity = await provider.exchange(
          bounded(url.searchParams.get("code"), 2048),
          attempt.verifier,
          attempt.nonce,
        );
        if (attempt.mfa && !identity.mfa) throw unauthorized();
        // Revoke the prior local session on reauthentication before issuing a new token.
        const previous = cookie(req, sessionName);
        if (attempt.switchBinding) {
          if (
            hash(previous) !== attempt.switchBinding ||
            identity.subject !== attempt.switchSubject
          )
            throw unauthorized();
          await store.retireContext(previous);
        } else if (previous)
          try {
            await store.logout(previous);
          } catch (e) {
            if (!(e instanceof SecurityError) || e.status !== 401) throw e;
          }
        const session = await store.login(
          attempt.tenant,
          identity,
          attempt.invitation,
        );
        redirect(
          settings.origin + (attempt.switchBinding ? "/auth/context" : "/auth"),
          [
            setCookie(attemptName, "", 0),
            setCookie(sessionName, session, 1800),
          ],
        );
        return true;
      }
      if (req.method === "POST" && url.pathname === "/auth/recovery") {
        await body(req);
        send(202, {
          message: "Si la cuenta existe, sigue el proceso del proveedor.",
          login: "/auth",
        });
        return true;
      }
      const session = cookie(req, sessionName);
      // F10.03: sandbox operational metadata and one authorized replay.
      if (/^\/api\/v1\/notification-deliveries(?:\/|$)/.test(url.pathname)) {
        if (settings.synthetic !== true)
          throw new SecurityError(404, "NOT_FOUND");
        if (url.search) throw bad();
        if (
          req.method === "GET" &&
          url.pathname === "/api/v1/notification-deliveries"
        ) {
          send(200, await store.listNotificationDeliveries(session));
          return true;
        }
        const replay =
          /^\/api\/v1\/notification-deliveries\/([a-f0-9-]{36})\/replay$/.exec(
            url.pathname,
          );
        if (
          req.method !== "POST" ||
          !replay ||
          req.headers["content-type"]?.split(";")[0] !== "application/json"
        )
          throw bad();
        if (req.headers["x-context-binding"] !== hash(session))
          throw new SecurityError(409, "STALE_CONTEXT");
        send(
          200,
          await store.replayNotificationDelivery(
            session,
            replay[1],
            await body(req, 4096),
          ),
        );
        return true;
      }
      // F10.02: sandbox template editor, immutable history and synthetic preview.
      if (
        /^\/(?:auth|api\/v1)\/notification-templates(?:\/|$)/.test(url.pathname)
      ) {
        if (settings.synthetic !== true)
          throw new SecurityError(404, "NOT_FOUND");
        const route =
          /^\/(auth|api\/v1)\/notification-templates(?:\/(preview|(workflow\.[a-z_]+)\/(in_app|email)\/(es-MX|en-US)\/(0|[1-9][0-9]{0,9})))?$/.exec(
            url.pathname,
          );
        if (!route || url.search) throw bad();
        const [, surface, suffix, event, channel, locale, rev] = route,
          html = surface === "auth";
        const page = async (/** @type {string} */ content) => {
          const context = await store.context(session);
          res.writeHead(200, {
            ...headers,
            "content-type": "text/html; charset=utf-8",
          });
          res.end(
            institutionalShell(
              content,
              context,
              "/auth/notification-templates",
            ),
          );
        };
        if (req.method === "GET" && !suffix) {
          const result = await store.listNotificationTemplates(session);
          if (html) await page(renderTemplateIndex(result.templates));
          else send(200, result);
          return true;
        }
        if (req.method === "GET" && event) {
          const result = await store.readNotificationTemplate(session, {
            event,
            channel,
            locale,
            revision: Number(rev),
          });
          if (html) {
            const list = await store.listNotificationTemplates(session);
            const editable = list.templates.some(
              (t) =>
                t.event === event &&
                t.channel === channel &&
                t.locale === locale &&
                t.revision === result.revision,
            );
            await page(renderTemplateEditor(result, hash(session), editable));
          } else send(200, result);
          return true;
        }
        if (
          req.method !== "POST" ||
          event ||
          (html && suffix) ||
          req.headers["content-type"]?.split(";")[0] !==
            (html ? "application/x-www-form-urlencoded" : "application/json")
        )
          throw bad();
        const data = await body(req, 16384);
        if (html) {
          if (data.context_binding !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          const names = [
            "context_binding",
            "event",
            "channel",
            "locale",
            "subject",
            "body",
            "expectedRevision",
            "scenario",
            "operation",
          ];
          if (
            Object.keys(data).length !== names.length ||
            !names.every((k) => typeof data[k] === "string") ||
            !/^(0|[1-9][0-9]{0,9})$/.test(data.expectedRevision)
          )
            throw bad();
          const candidate = {
            event: data.event,
            channel: data.channel,
            locale: data.locale,
            subject: data.subject,
            body: data.body.replaceAll("\r\n", "\n"),
          };
          const revision = Number(data.expectedRevision);
          if (data.operation === "preview") {
            const result = await store.previewNotificationTemplate(session, {
              ...candidate,
              scenario: data.scenario,
            });
            const detail = await store.readNotificationTemplate(session, {
              event: candidate.event,
              channel: candidate.channel,
              locale: candidate.locale,
              revision,
            });
            await page(
              renderTemplateEditor(
                { ...detail, subject: candidate.subject, body: candidate.body },
                hash(session),
                true,
                result,
              ),
            );
          } else if (data.operation === "save") {
            const saved = await store.saveNotificationTemplate(session, {
              ...candidate,
              expectedRevision: revision,
            });
            redirect(
              "/auth/notification-templates/" +
                [saved.event, saved.channel, saved.locale, saved.revision].join(
                  "/",
                ),
              [],
            );
          } else throw bad();
        } else {
          if (req.headers["x-context-binding"] !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          const result =
            suffix === "preview"
              ? await store.previewNotificationTemplate(session, data)
              : await store.saveNotificationTemplate(session, data);
          send(200, result);
        }
        return true;
      }
      // F10.01: own preferences and effect-free, admin-only recipient preview.
      if (
        /^\/(?:auth|api\/v1)\/(?:notification-preferences|notification-audience)(?:\/|$)/.test(
          url.pathname,
        )
      ) {
        if (settings.synthetic !== true)
          throw new SecurityError(404, "NOT_FOUND");
        const route =
          /^\/(auth|api\/v1)\/(notification-preferences|notification-audience)$/.exec(
            url.pathname,
          );
        if (
          !route ||
          url.search ||
          (route[1] === "auth" && route[2] === "notification-audience")
        )
          throw bad();
        const [, surface, resource] = route,
          html = surface === "auth";
        if (req.method === "GET" && resource === "notification-preferences") {
          const result = await store.notificationPreferences(session);
          if (html) {
            res.writeHead(200, {
              ...headers,
              "content-type": "text/html; charset=utf-8",
            });
            res.end(
              institutionalShell(
                renderNotificationPreferences(result, hash(session)),
                await store.context(session),
                "/auth/notification-preferences",
              ),
            );
          } else send(200, result);
          return true;
        }
        if (
          req.method !== "POST" ||
          req.headers["content-type"]?.split(";")[0] !==
            (html ? "application/x-www-form-urlencoded" : "application/json")
        )
          throw bad();
        const data = await body(req, 4096);
        let input = data;
        if (html) {
          if (data.context_binding !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (
            Object.keys(data).length !== 2 ||
            typeof data.payload !== "string"
          )
            throw bad();
          try {
            input = JSON.parse(data.payload);
          } catch {
            throw bad();
          }
        } else if (req.headers["x-context-binding"] !== hash(session))
          throw new SecurityError(409, "STALE_CONTEXT");
        const result =
          resource === "notification-preferences"
            ? await store.setNotificationPreference(session, input)
            : await store.previewNotificationAudience(session, input);
        if (html) redirect("/auth/notification-preferences", []);
        else send(200, result);
        return true;
      }
      // F09.05: versioned SLA and audited temporary delegation (synthetic admin MFA).
      if (/^\/(?:auth|api\/v1)\/flow-deadlines(?:\/|$)/.test(url.pathname)) {
        if (settings.synthetic !== true)
          throw new SecurityError(404, "NOT_FOUND");
        const route =
          /^\/(auth|api\/v1)\/flow-deadlines(?:\/(policies|([a-f0-9-]{36})\/(delegate|revoke)))?$/.exec(
            url.pathname,
          );
        if (!route || url.search) throw bad();
        const [, surface, operation, id, action] = route,
          html = surface === "auth";
        if (req.method === "GET" && !operation) {
          const result = await store.workflowDeadlineDashboard(session);
          if (html) {
            res.writeHead(200, {
              ...headers,
              "content-type": "text/html; charset=utf-8",
            });
            res.end(
              institutionalShell(
                renderWorkflowDeadlines(result, hash(session)),
                await store.context(session),
                "/auth/flow-deadlines",
              ),
            );
          } else send(200, result);
          return true;
        }
        if (
          req.method !== "POST" ||
          !operation ||
          req.headers["content-type"]?.split(";")[0] !==
            (html ? "application/x-www-form-urlencoded" : "application/json")
        )
          throw bad();
        const data = await body(req, 4096);
        let input = data;
        if (html) {
          if (data.context_binding !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (
            Object.keys(data).length !== 2 ||
            typeof data.payload !== "string"
          )
            throw bad();
          try {
            input = JSON.parse(data.payload);
          } catch {
            throw bad();
          }
        } else if (req.headers["x-context-binding"] !== hash(session))
          throw new SecurityError(409, "STALE_CONTEXT");
        const result =
          operation === "policies"
            ? await store.registerWorkflowSla(session, input)
            : action === "delegate"
              ? await store.delegateWorkflowTask(session, id, input)
              : await store.revokeWorkflowDelegation(session, id, input);
        if (html) redirect("/auth/flow-deadlines", []);
        else send(200, result);
        return true;
      }
      // F09.04 synthetic queue inspection and safe cancellation.
      if (/^\/(?:auth|api\/v1)\/flow-jobs(?:\/|$)/.test(url.pathname)) {
        if (settings.synthetic !== true)
          throw new SecurityError(404, "NOT_FOUND");
        const route =
          /^\/(auth|api\/v1)\/flow-jobs(?:\/([a-f0-9-]{36})\/cancel)?$/.exec(
            url.pathname,
          );
        if (!route || url.search) throw bad();
        const [, surface, id] = route;
        const html = surface === "auth";
        if (req.method === "GET" && !id) {
          const result = await store.workflowActionJobs(session);
          if (html) {
            const ctx = await store.context(session);
            res.writeHead(200, {
              ...headers,
              "content-type": "text/html; charset=utf-8",
            });
            res.end(
              institutionalShell(
                renderFlowJobs(result, hash(session)),
                ctx,
                "/auth/flow-jobs",
              ),
            );
          } else send(200, result);
          return true;
        }
        if (
          req.method !== "POST" ||
          !id ||
          req.headers["content-type"]?.split(";")[0] !==
            (html ? "application/x-www-form-urlencoded" : "application/json")
        )
          throw bad();
        const data = await body(req, 2048);
        let input = data;
        if (html) {
          if (data.context_binding !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (
            Object.keys(data).length !== 2 ||
            typeof data.expected_revision !== "string" ||
            !/^[1-9][0-9]?$/.test(data.expected_revision)
          )
            throw bad();
          input = { expectedRevision: Number(data.expected_revision) };
        } else if (req.headers["x-context-binding"] !== hash(session))
          throw new SecurityError(409, "STALE_CONTEXT");
        const result = await store.cancelWorkflowAction(session, id, input);
        if (html) redirect("/auth/flow-jobs", []);
        else send(200, result);
        return true;
      }
      // F09.03 sandbox runs and assigned human tasks.
      if (
        /^\/(?:auth|api\/v1)\/flow-(?:runs|tasks)(?:\/|$)/.test(url.pathname)
      ) {
        if (settings.synthetic !== true)
          throw new SecurityError(404, "NOT_FOUND");
        const route =
          /^\/(auth|api\/v1)\/flow-(runs|tasks)(?:\/([a-f0-9-]{36})(?:\/(start|decide))?)?$/.exec(
            url.pathname,
          );
        if (!route || url.search) throw bad();
        const [, surface, kind, id, action] = route,
          html = surface === "auth";
        const page = (
          /** @type {string} */ content,
          /** @type {import("@aulentis/database/security/store.mjs").InstitutionalContext} */ ctx,
        ) => {
          res.writeHead(200, {
            ...headers,
            "content-type": "text/html; charset=utf-8",
          });
          res.end(institutionalShell(content, ctx, "/auth/flow-" + kind));
        };
        if (req.method === "GET" && !action) {
          if (kind === "runs" && !id) {
            const result = await store.workflowRunList(session);
            if (html) {
              const ctx = await store.context(session);
              page(
                renderFlowRuns(
                  result.items,
                  hash(session),
                  ctx.role === "admin" && ctx.mfa,
                ),
                ctx,
              );
            } else send(200, result);
          } else if (kind === "tasks" && !id) {
            const result = await store.workflowTaskInbox(session);
            if (html)
              page(
                renderFlowTasks(result.items, hash(session)),
                await store.context(session),
              );
            else send(200, result);
          } else if (kind === "runs" && id) {
            const result = await store.workflowRunDetail(session, id);
            if (html) page(renderFlowRun(result), await store.context(session));
            else send(200, result);
          } else throw bad();
          return true;
        }
        if (
          req.method !== "POST" ||
          !id ||
          !(
            (kind === "runs" && action === "start") ||
            (kind === "tasks" && action === "decide")
          )
        )
          throw bad();
        if (
          req.headers["content-type"]?.split(";")[0] !==
          (html ? "application/x-www-form-urlencoded" : "application/json")
        )
          throw bad();
        const data = await body(req, 160000);
        /** @type {unknown} */ let input = data;
        if (html) {
          if (data.context_binding !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (kind === "runs") {
            if (
              Object.keys(data).length !== 2 ||
              typeof data.payload !== "string"
            )
              throw bad();
            try {
              input = JSON.parse(data.payload);
            } catch {
              throw bad();
            }
          } else {
            if (
              Object.keys(data).length !== 4 ||
              typeof data.decision_id !== "string" ||
              typeof data.expected_revision !== "string" ||
              !/^[1-9][0-9]?$/.test(data.expected_revision) ||
              typeof data.outcome !== "string"
            )
              throw bad();
            input = {
              decisionId: data.decision_id,
              expectedRevision: Number(data.expected_revision),
              outcome: data.outcome,
            };
          }
        } else if (req.headers["x-context-binding"] !== hash(session))
          throw new SecurityError(409, "STALE_CONTEXT");
        const result =
          kind === "runs"
            ? await store.startWorkflowRun(session, id, input)
            : await store.decideWorkflowTask(session, id, input);
        if (html)
          redirect(
            kind === "runs" ? "/auth/flow-runs/" + id : "/auth/flow-tasks",
            [],
          );
        else send(result.replayed ? 200 : 201, result);
        return true;
      }
      // F09.01: design-time only, explicitly restricted to the synthetic server.
      if (
        url.pathname === "/auth/workflows" ||
        url.pathname.startsWith("/auth/workflows/") ||
        url.pathname === "/api/v1/workflows" ||
        url.pathname.startsWith("/api/v1/workflows/")
      ) {
        if (settings.synthetic !== true)
          throw new SecurityError(404, "NOT_FOUND");
        authorize(await store.me(session), "studio.manage", true);
        const html = url.pathname.startsWith("/auth/workflows");
        const page = (
          /** @type {string} */ content,
          /** @type {import("@aulentis/database/security/store.mjs").InstitutionalContext} */ context,
          interactive = false,
        ) => {
          res.writeHead(200, {
            ...headers,
            "content-type": "text/html; charset=utf-8",
            ...(interactive
              ? {
                  "content-security-policy":
                    headers["content-security-policy"] +
                    "; script-src " +
                    workflowScriptHash,
                }
              : {}),
          });
          res.end(institutionalShell(content, context, "/auth/workflows"));
        };
        const listing =
          url.pathname === "/auth/workflows" ||
          url.pathname === "/api/v1/workflows";
        if (listing && req.method === "GET" && !url.search) {
          const list = await store.workflowList(session);
          if (html)
            page(
              renderWorkflowList(
                list,
                await store.exportCatalog(session, null),
              ),
              await store.context(session),
            );
          else send(200, list);
          return true;
        }
        if (url.pathname === "/auth/workflows/new" && req.method === "GET") {
          const entity = url.searchParams.get("entity");
          if (
            !validTenant(entity) ||
            url.searchParams.getAll("entity").length !== 1 ||
            [...url.searchParams.keys()].some((k) => k !== "entity")
          )
            throw bad();
          const catalog = await store.formulaCatalog(session, entity);
          page(
            renderWorkflowEditor(
              randomUUID(),
              {
                contractVersion: 1,
                entityId: catalog.entity_id,
                schemaRevision: catalog.schema_revision,
                name: "Nuevo flujo",
                nodes: [
                  { id: "inicio", type: "start", label: "Inicio", config: {} },
                  { id: "fin", type: "end", label: "Fin", config: {} },
                ],
                edges: [{ from: "inicio", to: "fin", route: "next" }],
              },
              0,
              hash(session),
              null,
              catalog.fields,
            ),
            await store.context(session),
            true,
          );
          return true;
        }
        const triggerRoute =
          /^\/(?:api\/v1|auth)\/workflows\/([a-f0-9-]{36})\/(triggers(?:\/([a-f0-9-]{36})\/(register|versions\/([1-9][0-9]?)))?|simulate)$/.exec(
            url.pathname,
          );
        if (triggerRoute) {
          if (url.search) throw bad();
          const [, id, action, triggerId, operation, rev] = triggerRoute;
          if (req.method === "GET" && action === "triggers") {
            const list = await store.workflowTriggers(session, id);
            if (html)
              page(
                renderWorkflowTriggers(
                  id,
                  await store.workflowDetail(session, id),
                  list.items,
                  hash(session),
                  randomUUID(),
                ),
                await store.context(session),
              );
            else send(200, list);
            return true;
          }
          if (req.method === "GET" && rev && !html) {
            send(
              200,
              await store.workflowTriggerVersion(
                session,
                id,
                triggerId,
                Number(rev),
              ),
            );
            return true;
          }
          if (
            req.method !== "POST" ||
            (action !== "simulate" && operation !== "register")
          )
            throw bad();
          if (
            req.headers["content-type"]?.split(";")[0] !==
            (html ? "application/x-www-form-urlencoded" : "application/json")
          )
            throw bad();
          const data = await body(req, 160000);
          /** @type {unknown} */ let input = data;
          if (html) {
            if (data.context_binding !== hash(session))
              throw new SecurityError(409, "STALE_CONTEXT");
            const keys =
              operation === "register"
                ? [
                    "context_binding",
                    "workflow_revision",
                    "expected_revision",
                    "kind",
                    "selector",
                  ]
                : data.source === "candidate"
                  ? [
                      "context_binding",
                      "source",
                      "workflow_revision",
                      "kind",
                      "selector",
                      "event",
                      "values",
                      "decisions",
                    ]
                  : [
                      "context_binding",
                      "source",
                      "trigger_id",
                      "trigger_revision",
                      "event",
                      "values",
                      "decisions",
                    ];
            if (
              Object.keys(data).length !== keys.length ||
              !keys.every((k) => typeof data[k] === "string")
            )
              throw bad();
            const integer = (/** @type {unknown} */ v) => {
              if (typeof v !== "string" || !/^(0|[1-9][0-9]{0,2})$/.test(v))
                throw bad();
              return Number(v);
            };
            const definition = () => {
              const k =
                data.kind === "record_changed"
                  ? "field"
                  : data.kind === "scheduled_date"
                    ? "date"
                    : data.kind === "api_event"
                      ? "name"
                      : null;
              if (!k) throw bad();
              return {
                contractVersion: 1,
                kind: data.kind,
                config: { [k]: data.selector },
              };
            };
            if (operation === "register")
              input = {
                expectedRevision: integer(data.expected_revision),
                workflowRevision: integer(data.workflow_revision),
                definition: definition(),
              };
            else {
              try {
                const common = {
                  event: JSON.parse(data.event),
                  values: JSON.parse(data.values),
                  decisions: JSON.parse(data.decisions),
                };
                if (data.source === "candidate")
                  input = {
                    source: "candidate",
                    workflowRevision: integer(data.workflow_revision),
                    trigger: definition(),
                    ...common,
                  };
                else if (data.source === "registered")
                  input = {
                    source: "registered",
                    triggerId: data.trigger_id,
                    triggerRevision: integer(data.trigger_revision),
                    ...common,
                  };
                else throw bad();
              } catch {
                throw bad();
              }
            }
          } else if (req.headers["x-context-binding"] !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (operation === "register") {
            const result = await store.registerWorkflowTrigger(
              session,
              id,
              triggerId,
              input,
            );
            if (html) redirect("/auth/workflows/" + id + "/triggers", []);
            else send(201, result);
          } else {
            const result = await store.previewWorkflow(session, id, input);
            if (html)
              page(renderWorkflowPreview(result), await store.context(session));
            else send(200, result);
          }
          return true;
        }
        const route =
          /^\/(?:api\/v1|auth)\/workflows\/([a-f0-9-]{36})(?:\/(draft|publish|versions\/([1-9][0-9]{0,2})))?$/.exec(
            url.pathname,
          );
        if (!route || url.search) throw bad();
        const [, id, action, rev] = route;
        if (req.method === "GET") {
          if (rev) {
            const version = await store.workflowVersion(
              session,
              id,
              Number(rev),
            );
            if (html)
              page(
                renderWorkflowVersion(version),
                await store.context(session),
              );
            else send(200, version);
          } else if (!action) {
            const detail = await store.workflowDetail(session, id);
            if (html)
              page(
                renderWorkflowEditor(
                  id,
                  detail.latest.snapshot,
                  detail.latest.revision,
                  hash(session),
                  detail,
                  detail.fields,
                ),
                await store.context(session),
                true,
              );
            else send(200, detail);
          } else throw bad();
          return true;
        }
        if (
          req.method !== "POST" ||
          !["draft", "publish"].includes(action ?? "")
        )
          throw bad();
        const type = req.headers["content-type"]?.split(";")[0];
        if (
          type !==
          (html ? "application/x-www-form-urlencoded" : "application/json")
        )
          throw bad();
        const data = await body(req, 160000);
        /** @type {unknown} */ let input = data;
        if (html) {
          if (data.context_binding !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (
            Object.keys(data).length !== 2 ||
            typeof data.payload !== "string"
          )
            throw bad();
          try {
            input = JSON.parse(data.payload);
          } catch {
            throw bad();
          }
        } else if (req.headers["x-context-binding"] !== hash(session))
          throw new SecurityError(409, "STALE_CONTEXT");
        const result =
          action === "draft"
            ? await store.saveWorkflow(session, id, input)
            : await store.publishWorkflow(session, id, input);
        if (html) redirect("/auth/workflows/" + id, []);
        else send(201, result);
        return true;
      }
      // Sandbox-only formula publication; all mutations use exact origin and session binding.
      if (
        url.pathname === "/auth/formulas" ||
        url.pathname.startsWith("/api/v1/formulas/") ||
        url.pathname.startsWith("/auth/formulas/")
      ) {
        const html = url.pathname.startsWith("/auth/formulas");
        const page = (
          /** @type {string} */ content,
          /** @type {import("@aulentis/database/security/store.mjs").InstitutionalContext} */ context,
        ) => {
          res.writeHead(200, {
            ...headers,
            "content-type": "text/html; charset=utf-8",
          });
          res.end(institutionalShell(content, context, "/auth/formulas"));
        };
        if (url.pathname === "/auth/formulas" && req.method === "GET") {
          authorize(await store.me(session), "studio.manage", true);
          if (
            [...url.searchParams.keys()].some((k) => k !== "entity") ||
            url.searchParams.getAll("entity").length > 1
          )
            throw bad();
          const entity = url.searchParams.get("entity");
          if (entity) {
            if (!validTenant(entity)) throw bad();
            redirect("/auth/formulas/entities/" + entity, []);
          } else
            page(
              renderFormulaLanding(await store.exportCatalog(session, null)),
              await store.context(session),
            );
          return true;
        }
        const entityRoute =
          /^\/(api\/v1|auth)\/formulas\/entities\/([a-f0-9-]{36})(?:\/(publish|history))?$/.exec(
            url.pathname,
          );
        const jobRoute =
          /^\/(api\/v1|auth)\/formulas\/jobs(?:\/([a-f0-9-]{36})(?:\/records\/([a-f0-9-]{36}))?)?$/.exec(
            url.pathname,
          );
        if (url.search || (!entityRoute && !jobRoute)) throw bad();
        if (entityRoute && req.method === "GET") {
          const [, , entity, action] = entityRoute;
          if (action === "publish") throw bad();
          const history = await store.formulaHistory(session, entity);
          if (action === "history" && !html) {
            send(200, history);
            return true;
          }
          const catalog = await store.formulaCatalog(session, entity);
          if (html)
            page(
              renderFormulaCatalog(catalog, history.items, hash(session)),
              await store.context(session),
            );
          else send(200, action === "history" ? history : catalog);
          return true;
        }
        if (jobRoute && !jobRoute[2] && req.method === "GET") {
          const jobs = await store.formulaJobs(session);
          if (html)
            page(renderFormulaJobs(jobs.items), await store.context(session));
          else send(200, jobs);
          return true;
        }
        if (jobRoute && jobRoute[2] && req.method === "GET") {
          const job = await store.formulaJob(
            session,
            jobRoute[2],
            jobRoute[3] ?? null,
          );
          if (html) page(renderFormulaJob(job), await store.context(session));
          else send(200, job);
          return true;
        }
        if (req.method !== "POST") throw bad();
        authorize(await store.me(session), "studio.manage", true);
        const data = await body(req, 160000);
        /** @type {unknown} */
        let input = data;
        if (html) {
          if (data.context_binding !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (
            Object.keys(data).some(
              (k) => !["context_binding", "payload"].includes(k),
            ) ||
            typeof data.payload !== "string"
          )
            throw bad();
          try {
            input = JSON.parse(data.payload);
          } catch {
            throw bad();
          }
        } else {
          if (req.headers["x-context-binding"] !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (req.headers["content-type"]?.split(";")[0] !== "application/json")
            throw bad();
        }
        if (entityRoute?.[3] === "publish") {
          const result = await store.publishFormula(
            session,
            entityRoute[2],
            input,
          );
          if (html) redirect("/auth/formulas/entities/" + entityRoute[2], []);
          else send(201, result);
        } else if (jobRoute && !jobRoute[2]) {
          const job = await store.enqueueFormula(session, input);
          if (html) redirect("/auth/formulas/jobs/" + job.id, []);
          else send(202, job);
        } else throw bad();
        return true;
      }
      if (
        url.pathname === "/auth/exports" ||
        url.pathname === "/api/v1/exports"
      ) {
        const html = url.pathname === "/auth/exports";
        if (req.method === "GET" && html) {
          if (
            [...url.searchParams.keys()].some((k) => k !== "entity") ||
            url.searchParams.getAll("entity").length > 1
          )
            throw bad();
          const selected = url.searchParams.get("entity");
          const catalog = await store.exportCatalog(session, selected);
          const context = await store.context(session);
          res.writeHead(200, {
            ...headers,
            "content-type": "text/html; charset=utf-8",
          });
          res.end(
            institutionalShell(
              renderExports(catalog, hash(session), selected),
              context,
              url.pathname,
            ),
          );
        } else if (req.method === "POST" && !url.search) {
          const form = await body(req, 8192);
          let input = form;
          if (html) {
            if (form.context_binding !== hash(session))
              throw new SecurityError(409, "STALE_CONTEXT");
            if (
              Object.keys(form).some(
                (k) =>
                  ![
                    "context_binding",
                    "entityId",
                    "idempotencyKey",
                    "format",
                    "locale",
                    "q",
                    "field",
                    "value",
                  ].includes(k),
              )
            )
              throw bad();
            input = {
              entityId: form.entityId,
              idempotencyKey: form.idempotencyKey,
              format: form.format,
              locale: form.locale,
              filter: { q: form.q, field: form.field, value: form.value },
            };
          } else {
            if (req.headers["x-context-binding"] !== hash(session))
              throw new SecurityError(409, "STALE_CONTEXT");
            if (
              req.headers["content-type"]?.split(";")[0] !== "application/json"
            )
              throw bad();
          }
          const job = await store.enqueueExport(session, input);
          if (html) redirect("/auth/exports/" + job.id, []);
          else send(202, job);
        } else throw bad();
        return true;
      }
      const exportRoute =
        /^\/(api\/v1|auth)\/exports\/([a-f0-9-]{36})(?:\/(download))?$/.exec(
          url.pathname,
        );
      if (exportRoute) {
        const [, prefix, id, action] = exportRoute;
        const html = prefix === "auth";
        if (url.search) throw bad();
        if (req.method === "GET" && !action) {
          const job = await store.exportStatus(session, id);
          if (html) {
            const context = await store.context(session);
            res.writeHead(200, {
              ...headers,
              "content-type": "text/html; charset=utf-8",
            });
            res.end(
              institutionalShell(
                renderExportJob(job, hash(session)),
                context,
                "/auth/exports",
              ),
            );
          } else send(200, job);
        } else if (req.method === "POST" && action === "download") {
          const data = await body(req, 1024);
          if (html) {
            if (data.context_binding !== hash(session))
              throw new SecurityError(409, "STALE_CONTEXT");
            if (Object.keys(data).some((k) => k !== "context_binding"))
              throw bad();
          } else {
            if (req.headers["x-context-binding"] !== hash(session))
              throw new SecurityError(409, "STALE_CONTEXT");
            if (
              req.headers["content-type"]?.split(";")[0] !==
                "application/json" ||
              Object.keys(data).length
            )
              throw bad();
          }
          const file = await store.downloadExport(session, id, requestId);
          res.writeHead(200, {
            ...headers,
            "content-type":
              file.format === "csv"
                ? "text/csv; charset=utf-8"
                : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "content-disposition":
              'attachment; filename="aulentis-export.' + file.format + '"',
            "content-length": file.artifact.length,
            "x-content-sha256": file.sha256,
          });
          res.end(file.artifact);
        } else throw bad();
        return true;
      }
      if (req.method === "POST" && url.pathname === "/api/v1/imports") {
        authorize(await store.me(session), "studio.manage", true);
        if (
          req.headers["x-context-binding"] !== undefined &&
          req.headers["x-context-binding"] !== hash(session)
        )
          throw new SecurityError(409, "STALE_CONTEXT");
        const filename = req.headers["x-file-name"],
          mime = req.headers["content-type"];
        if (
          typeof filename !== "string" ||
          typeof mime !== "string" ||
          url.search
        )
          throw bad();
        const format = importFormat(filename, mime);
        const summary = await quarantineImport(req, format);
        send(200, await store.importReceipt(session, summary));
        return true;
      }
      if (req.method === "GET" && url.pathname === "/auth/imports") {
        authorize(await store.me(session), "studio.manage", true);
        const context = await store.context(session);
        const catalog = await store.recordCatalog(session, null);
        res.writeHead(200, {
          ...headers,
          "content-type": "text/html; charset=utf-8",
          "content-security-policy":
            headers["content-security-policy"] +
            "; script-src " +
            importScriptHash,
        });
        res.end(
          institutionalShell(
            renderImports(hash(session), catalog.items),
            context,
            url.pathname,
          ),
        );
        return true;
      }
      const stageRoute = /^\/api\/v1\/imports\/([a-f0-9-]{36})\/stage$/.exec(
        url.pathname,
      );
      if (stageRoute) {
        if (req.method !== "POST" || url.search) throw bad();
        if (req.headers["x-context-binding"] !== hash(session))
          throw new SecurityError(409, "STALE_CONTEXT");
        const encoded = req.headers["x-stage-options"];
        if (typeof encoded !== "string" || encoded.length > 1024) throw bad();
        let options;
        try {
          options = stageOptions(JSON.parse(encoded));
        } catch {
          throw bad();
        }
        const history = await store.mappingHistory(session, stageRoute[1]);
        if (history.version !== options.mappingVersion)
          throw new SecurityError(409, "MAPPING_VERSION_CONFLICT");
        const mapping = savedMapping(history.items[0]);
        const filename = req.headers["x-file-name"],
          mime = req.headers["content-type"];
        if (typeof filename !== "string" || typeof mime !== "string")
          throw bad();
        const format = importFormat(filename, mime);
        /** @type {import("./import-ingest.mjs").ImportWorkbook} */
        const workbook = { sheets: [], dateSystem: "1900" };
        const summary = await quarantineImport(
          req,
          format,
          undefined,
          workbook,
        );
        await store.mappingHistory(session, stageRoute[1], summary.sha256);
        const source = prepareStage(workbook, mapping);
        send(
          200,
          await store.stageImport(
            session,
            stageRoute[1],
            summary.sha256,
            options,
            source,
          ),
        );
        return true;
      }
      if (url.pathname === "/api/v1/import-batches") {
        if (
          req.method !== "GET" ||
          [...url.searchParams.keys()].some((key) => key !== "after") ||
          url.searchParams.getAll("after").length > 1
        )
          throw bad();
        send(
          200,
          await store.importHistory(session, url.searchParams.get("after")),
        );
        return true;
      }
      const reconcileRoute =
        /^\/api\/v1\/import-stages\/([a-f0-9-]{36})\/(report|rollback)$/.exec(
          url.pathname,
        );
      if (reconcileRoute) {
        if (url.search) throw bad();
        if (req.method === "GET" && reconcileRoute[2] === "report") {
          send(200, await store.importReport(session, reconcileRoute[1]));
        } else if (req.method === "POST" && reconcileRoute[2] === "rollback") {
          if (req.headers["x-context-binding"] !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (req.headers["content-type"]?.split(";")[0] !== "application/json")
            throw bad();
          send(
            200,
            await store.rollbackImport(
              session,
              reconcileRoute[1],
              await body(req, 1024),
            ),
          );
        } else throw bad();
        return true;
      }
      const confirmRoute =
        /^\/api\/v1\/import-stages\/([a-f0-9-]{36})\/(commit|cancel|result)$/.exec(
          url.pathname,
        );
      if (confirmRoute) {
        if (url.search) throw bad();
        if (confirmRoute[2] === "result" && req.method === "GET")
          send(200, await store.readOutcome(session, confirmRoute[1]));
        else if (req.method === "POST" && confirmRoute[2] !== "result") {
          if (req.headers["x-context-binding"] !== hash(session))
            throw new SecurityError(409, "STALE_CONTEXT");
          if (req.headers["content-type"]?.split(";")[0] !== "application/json")
            throw bad();
          send(
            200,
            await store.confirmImport(
              session,
              confirmRoute[1],
              confirmRoute[2],
              await body(req, 1024),
            ),
          );
        } else throw bad();
        return true;
      }
      const stageRead =
        /^\/api\/v1\/import-stages\/([a-f0-9-]{36})(?:\/(errors))?$/.exec(
          url.pathname,
        );
      if (stageRead) {
        if (req.method !== "GET" || url.search) throw bad();
        const result = await store.readStage(
          session,
          stageRead[1],
          !!stageRead[2],
        );
        if (!stageRead[2]) send(200, result);
        else {
          // No source values in this report. Closed alphabet neutralizes spreadsheet formulas.
          const csv =
            "sheet,row,column,field,code\r\n" +
            (result.errors_json ?? [])
              .map((e) =>
                [e.sheet, e.row, e.column, e.field, e.code]
                  .map((v) =>
                    /^[A-Za-z0-9_]+$/.test(String(v)) ? String(v) : "INVALID",
                  )
                  .join(","),
              )
              .join("\r\n");
          res.writeHead(200, {
            ...headers,
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="staging-errors.csv"',
          });
          res.end(csv);
        }
        return true;
      }
      const mappingRoute =
        /^\/api\/v1\/imports\/([a-f0-9-]{36})\/(analysis|preview|mapping)$/.exec(
          url.pathname,
        );
      if (mappingRoute) {
        if (url.search) throw bad();
        const [, id, operation] = mappingRoute;
        if (req.method === "GET" && operation === "mapping") {
          send(200, await store.mappingHistory(session, id));
          return true;
        }
        if (req.method !== "POST") throw bad();
        if (req.headers["x-context-binding"] !== hash(session))
          throw new SecurityError(409, "STALE_CONTEXT");
        await store.mappingHistory(session, id);
        const filename = req.headers["x-file-name"],
          mime = req.headers["content-type"];
        if (typeof filename !== "string" || typeof mime !== "string")
          throw bad();
        const format = importFormat(filename, mime);
        /** @type {import("./import-ingest.mjs").ImportWorkbook} */
        const workbook = { sheets: [], dateSystem: "1900" };
        const summary = await quarantineImport(
          req,
          format,
          undefined,
          workbook,
        );
        const history = await store.mappingHistory(session, id, summary.sha256);
        if (operation === "analysis") {
          const sheet = Number(req.headers["x-sheet"] ?? 1);
          const header = Number(
            req.headers["x-header-row"] ??
              workbook.sheets[sheet - 1]?.rows.keys().next().value,
          );
          send(200, {
            ...analyzeWorkbook(workbook, sheet, header),
            version: history.version,
          });
          return true;
        }
        const raw = req.headers["x-import-mapping"];
        if (typeof raw !== "string" || raw.length > 8192) throw bad();
        let config;
        try {
          config = parseMapping(JSON.parse(raw));
        } catch {
          throw bad();
        }
        const analysis = analyzeWorkbook(
          workbook,
          config.sheet,
          config.header,
          config,
        );
        // An invalid conversion is a diagnostic, not a record write. Saving unresolved mappings is allowed
        // for correction in later versions; staging will enforce full validation.
        const saved = await store.saveMapping(
          session,
          id,
          summary.sha256,
          config,
          operation === "preview",
        );
        send(200, { ...analysis, saved });
        return true;
      }
      const importRoute = /^\/api\/v1\/imports\/([a-f0-9-]{36})$/.exec(
        url.pathname,
      );
      if (req.method === "GET" && importRoute) {
        if (url.search) throw bad();
        send(200, await store.readImportReceipt(session, importRoute[1]));
        return true;
      }
      const binding = hash(session);
      /** @param {Record<string, unknown>} data */
      const checkBinding = (data) => {
        if (data.context_binding !== binding)
          throw new SecurityError(409, "STALE_CONTEXT");
        delete data.context_binding;
      };
      if (
        req.method === "GET" &&
        ["/auth/studio", "/api/v1/studio/entities"].includes(url.pathname)
      ) {
        const catalog = await store.recordCatalog(
          session,
          url.searchParams.get("after"),
        );
        if (url.pathname.startsWith("/api/")) send(200, catalog);
        else {
          const context = await store.context(session);
          res.writeHead(200, {
            ...headers,
            "content-type": "text/html; charset=utf-8",
          });
          res.end(
            institutionalShell(
              renderRecordCatalog(catalog),
              context,
              url.pathname,
            ),
          );
        }
        return true;
      }
      const migrationRoute =
        /^\/api\/v1\/studio\/entities\/([a-f0-9-]{36})\/migrations(?:\/(preview|apply|rollback-preview|rollback))?$/.exec(
          url.pathname,
        );
      if (
        migrationRoute &&
        ((req.method === "GET" && !migrationRoute[2]) ||
          (req.method === "POST" && migrationRoute[2]))
      ) {
        if (
          req.method === "POST" &&
          req.headers["content-type"]?.split(";")[0] !== "application/json"
        )
          throw bad();
        send(
          200,
          await store.studioMigration(
            session,
            migrationRoute[1],
            migrationRoute[2] ?? "history",
            req.method === "GET" ? null : await body(req, 102400),
          ),
        );
        return true;
      }
      const grantRoute =
        /^\/api\/v1\/studio\/entities\/([a-f0-9-]{36})\/grants$/.exec(
          url.pathname,
        );
      if (grantRoute && ["GET", "POST"].includes(req.method ?? "")) {
        if (
          req.method === "POST" &&
          req.headers["content-type"]?.split(";")[0] !== "application/json"
        )
          throw bad();
        send(
          200,
          await store.studioGrant(
            session,
            grantRoute[1],
            req.method === "GET" ? null : await body(req, 102400),
          ),
        );
        return true;
      }
      const recordRoute =
        /^\/(api\/v1|auth)\/studio\/entities\/([a-f0-9-]{36})\/records(?:\/([a-f0-9-]{36})(?:\/(save|delete))?)?$/.exec(
          url.pathname,
        );
      if (recordRoute && req.method === "GET" && !recordRoute[4]) {
        const [, prefix, entity, rid] = recordRoute;
        const query = Object.fromEntries(url.searchParams);
        if (
          Object.keys(query).some(
            (k) =>
              !(
                rid
                  ? ["before"]
                  : [
                      "view",
                      "q",
                      "field",
                      "value",
                      "group",
                      "after",
                      "month",
                      ...(prefix === "api/v1" ? ["export"] : []),
                    ]
              ).includes(k),
          )
        )
          throw bad();
        if (prefix === "api/v1")
          send(
            200,
            rid
              ? await store.recordRead(
                  session,
                  entity,
                  rid,
                  url.searchParams.get("before"),
                )
              : await store.recordList(session, entity, query),
            query.export === "1"
              ? {
                  "content-disposition":
                    'attachment; filename="studio-records.json"',
                }
              : {},
          );
        else {
          const context = await store.context(session);
          const html = rid
            ? renderRecordDetail(
                url.pathname,
                await store.recordRead(
                  session,
                  entity,
                  rid,
                  url.searchParams.get("before"),
                ),
                binding,
              )
            : renderRecordList(
                url.pathname,
                await store.recordList(session, entity, query),
                query,
                binding,
              );
          res.writeHead(200, {
            ...headers,
            "content-type": "text/html; charset=utf-8",
          });
          res.end(institutionalShell(html, context, url.pathname));
        }
        return true;
      }
      if (
        recordRoute &&
        req.method === "POST" &&
        recordRoute[3] &&
        recordRoute[4]
      ) {
        const [, prefix, entity, rid, operation] = recordRoute;
        const type = req.headers["content-type"]?.split(";")[0];
        if (
          (prefix === "api/v1" && type !== "application/json") ||
          (prefix === "auth" && type !== "application/x-www-form-urlencoded")
        )
          throw bad();
        const data = await body(req, prefix === "auth" ? 350000 : 102400);
        if (prefix === "auth") {
          checkBinding(data);
          if (
            typeof data.expectedRevision !== "string" ||
            !/^\d{1,5}$/.test(data.expectedRevision)
          )
            throw bad();
          data.expectedRevision = Number(data.expectedRevision);
          if (operation === "save") {
            if (typeof data.values !== "string") throw bad();
            try {
              data.values = JSON.parse(data.values);
            } catch {
              throw bad();
            }
          }
        }
        const result = await store.recordWrite(
          session,
          entity,
          rid,
          operation,
          data,
        );
        if (prefix === "api/v1") send(200, result);
        else
          redirect(
            settings.origin +
              "/auth/studio/entities/" +
              entity +
              "/records" +
              (operation === "delete" ? "" : "/" + rid),
            [],
          );
        return true;
      }
      const studio =
        /^\/api\/v1\/studio\/entities\/([a-f0-9-]{36})(?:\/(draft|publish|retire))?$/i.exec(
          url.pathname,
        );
      if (studio && req.method === "GET" && !studio[2]) {
        send(
          200,
          await store.studioRead(
            session,
            studio[1],
            url.searchParams.get("revision"),
          ),
        );
      } else if (studio && req.method === "POST" && studio[2]) {
        if (req.headers["content-type"]?.split(";")[0] !== "application/json")
          throw bad();
        const operation = studio[2].toLowerCase();
        const action =
          operation === "publish"
            ? "published"
            : operation === "retire"
              ? "retired"
              : "draft";
        send(
          200,
          await store.studioWrite(
            session,
            studio[1],
            action,
            await body(req, 102400),
          ),
        );
      } else if (req.method === "GET" && url.pathname === "/api/v1/audit") {
        send(
          200,
          await store.auditHistory(session, url.searchParams.get("cursor")),
        );
      } else if (req.method === "GET" && url.pathname === "/auth/context") {
        const context = await store.context(session);
        const locale = (await store.settings(session)).locale;
        res.writeHead(200, {
          ...headers,
          "referrer-policy": "same-origin",
          "content-type": "text/html; charset=utf-8",
        });
        res.end(
          institutionalShell(
            renderDashboard(context, binding, locale),
            context,
            url.pathname,
            (url.searchParams.get("navq") ?? "").slice(0, 80),
            locale,
          ),
        );
      } else if (req.method === "GET" && url.pathname === "/api/v1/context")
        send(200, await store.context(session));
      else if (
        req.method === "POST" &&
        ["/auth/context/campus", "/api/v1/context"].includes(url.pathname)
      ) {
        const data = await body(req);
        if (url.pathname.startsWith("/auth/")) checkBinding(data);
        if (Object.keys(data).length !== 1 || !Object.hasOwn(data, "campus_id"))
          throw bad();
        const context = await store.selectContext(
          session,
          data.campus_id === "" && url.pathname.startsWith("/auth/")
            ? null
            : data.campus_id,
        );
        if (url.pathname.startsWith("/auth/"))
          redirect(settings.origin + "/auth/context", []);
        else send(200, context);
      } else if (
        req.method === "POST" &&
        /^\/auth\/organization\/(campuses|buildings|departments|positions)$/.test(
          url.pathname,
        )
      ) {
        const data = await body(req);
        checkBinding(data);
        if (!["true", "false"].includes(data.active)) throw bad();
        data.active = data.active === "true";
        if (data.revision !== undefined) {
          if (typeof data.revision !== "string" || !/^\d+$/.test(data.revision))
            throw bad();
          data.revision = Number(data.revision);
        }
        for (const key of ["parent_id", "building_id"])
          if (data[key] === "") data[key] = null;
        await store.mutateOrganization(
          session,
          url.pathname.split("/").at(-1),
          data,
        );
        redirect(settings.origin + "/auth/organization", []);
      } else if (
        req.method === "POST" &&
        url.pathname === "/auth/memberships/invite"
      ) {
        const data = await body(req);
        checkBinding(data);
        if (Object.keys(data).some((k) => !["subject", "role"].includes(k)))
          throw bad();
        send(
          201,
          await store.invite(
            session,
            bounded(data.subject, 200),
            bounded(data.role, 20),
          ),
        );
      } else if (req.method === "GET" && url.pathname === "/auth/settings") {
        const actor = await store.me(session);
        const config = await store.settings(session);
        const context = await store.context(session);
        const locale = config.locale;
        res.writeHead(200, {
          ...headers,
          "referrer-policy": "same-origin",
          "content-type": "text/html; charset=utf-8",
        });
        res.end(
          institutionalShell(
            renderSettings(
              config,
              actor.role === "admin" && actor.mfa,
              binding,
            ),
            context,
            url.pathname,
            "",
            locale,
          ),
        );
      } else if (req.method === "POST" && url.pathname === "/auth/settings") {
        const data = await body(req);
        checkBinding(data);
        if (
          typeof data.version !== "string" ||
          !/^\d+$/.test(data.version) ||
          typeof data.week_start !== "string" ||
          !/^\d+$/.test(data.week_start) ||
          typeof data.holidays !== "string"
        )
          throw bad();
        data.version = Number(data.version);
        data.week_start = Number(data.week_start);
        try {
          data.holidays = JSON.parse(data.holidays);
        } catch {
          throw bad();
        }
        await store.updateSettings(session, data);
        redirect(settings.origin + "/auth/settings", []);
      } else if (req.method === "GET" && url.pathname === "/api/v1/settings")
        send(200, await store.settings(session));
      else if (
        req.method === "GET" &&
        url.pathname === "/api/v1/settings/history"
      )
        send(
          200,
          await store.settingsHistory(
            session,
            Number(url.searchParams.get("before") ?? 2147483647),
          ),
        );
      else if (req.method === "POST" && url.pathname === "/api/v1/settings")
        send(200, await store.updateSettings(session, await body(req)));
      else if (req.method === "GET" && url.pathname === "/auth/memberships") {
        const members = await store.membershipDetails(session);
        const context = await store.context(session);
        const locale = (await store.settings(session)).locale;
        res.writeHead(200, {
          ...headers,
          "referrer-policy": "same-origin",
          "content-type": "text/html; charset=utf-8",
        });
        res.end(
          institutionalShell(
            renderMemberships(members, binding, locale),
            context,
            url.pathname,
            "",
            locale,
          ),
        );
      } else if (
        req.method === "POST" &&
        url.pathname === "/auth/memberships/manage"
      ) {
        const data = await body(req);
        checkBinding(data);
        if (typeof data.revision !== "string" || !/^\d+$/.test(data.revision))
          throw bad();
        data.revision = Number(data.revision);
        if (data.department_id === "") data.department_id = null;
        await store.manageMembership(session, data);
        redirect(settings.origin + "/auth/memberships", []);
      } else if (
        req.method === "GET" &&
        url.pathname === "/api/v1/memberships/details"
      )
        send(200, await store.membershipDetails(session));
      else if (
        req.method === "POST" &&
        url.pathname === "/api/v1/memberships/manage"
      )
        send(200, await store.manageMembership(session, await body(req)));
      else if (
        req.method === "GET" &&
        url.pathname.startsWith("/api/v1/departments/")
      )
        send(200, await store.department(session, url.pathname.slice(20)));
      else if (req.method === "GET" && url.pathname === "/auth/organization") {
        const tree = await store.organization(session);
        const actor = await store.me(session);
        const context = await store.context(session);
        const locale = (await store.settings(session)).locale;
        res.writeHead(200, {
          ...headers,
          "referrer-policy": "same-origin",
          "content-type": "text/html; charset=utf-8",
        });
        res.end(
          institutionalShell(
            renderOrganization(
              tree,
              actor.mfa ? renderOrganizationEditor(tree, binding, locale) : "",
              locale,
            ),
            context,
            url.pathname,
            "",
            locale,
          ),
        );
      } else if (req.method === "GET" && url.pathname === "/api/v1/me")
        send(200, await store.me(session));
      else if (req.method === "GET" && url.pathname === "/api/v1/organization")
        send(200, await store.organization(session));
      else if (
        req.method === "POST" &&
        /^\/api\/v1\/organization\/(campuses|buildings|departments|positions)$/.test(
          url.pathname,
        )
      ) {
        send(
          200,
          await store.mutateOrganization(
            session,
            url.pathname.split("/").at(-1),
            await body(req),
          ),
        );
      } else if (
        req.method === "GET" &&
        url.pathname === "/api/v1/security-notices"
      )
        send(200, await store.notices(session));
      else if (req.method === "GET" && url.pathname === "/api/v1/memberships")
        send(200, await store.memberships(session));
      else if (
        req.method === "GET" &&
        url.pathname.startsWith("/api/v1/campuses/")
      )
        send(200, await store.campus(session, url.pathname.slice(17)));
      else if (
        req.method === "POST" &&
        url.pathname === "/api/v1/invitations"
      ) {
        const data = await body(req);
        if (Object.keys(data).some((k) => !["subject", "role"].includes(k)))
          throw bad();
        send(
          201,
          await store.invite(
            session,
            bounded(data.subject, 200),
            bounded(data.role, 20),
          ),
        );
      } else if (
        req.method === "POST" &&
        url.pathname === "/api/v1/memberships/suspend"
      ) {
        const data = await body(req);
        if (Object.keys(data).some((k) => k !== "subject")) throw bad();
        send(200, await store.suspend(session, bounded(data.subject, 200)));
      } else if (req.method === "POST" && url.pathname === "/auth/logout") {
        await store.logout(session);
        redirect(provider.logout(), [setCookie(sessionName, "", 0)]);
      } else send(404, { code: "NOT_FOUND", requestId });
    } catch (e) {
      const status = e instanceof SecurityError ? e.status : 503;
      send(status, {
        code: e instanceof SecurityError ? e.message : "UNAVAILABLE",
        requestId,
      });
    }
    return true;
  };
}
