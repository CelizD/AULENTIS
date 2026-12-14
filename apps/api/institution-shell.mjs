import { createHash } from "node:crypto";

const stylesheet = `
:root{color-scheme:light;--canvas:#f4f6fa;--surface:#fff;--text:#16243b;--muted:#53647a;--border:#64748b;--primary:#2358bf;--on-primary:#fff;--focus:#08766a}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--canvas:#101827;--surface:#1c293d;--text:#f1f5f9;--muted:#b9c8db;--border:#8296af;--primary:#9abaff;--on-primary:#101827;--focus:#99f6e4}}
*{box-sizing:border-box}body{margin:0;background:var(--canvas);color:var(--text);font:1rem/1.5 Inter,Geist,system-ui,sans-serif;overflow-wrap:anywhere}a{color:var(--primary);text-underline-offset:3px}
:where(a,button,input,select,textarea):focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.shell-header{padding:16px 24px;background:var(--surface);border-bottom:1px solid var(--border);display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}.shell-brand{font-weight:800;letter-spacing:.13em}.shell-context{margin:0;color:var(--muted)}
.institution-shell{display:grid;grid-template-columns:minmax(180px,240px) minmax(0,1fr);gap:16px;max-width:1440px;margin:auto;padding:16px}
.shell-nav{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px;align-self:start;min-width:0}
.shell-nav ul{list-style:none;padding:0;margin:12px 0;display:grid;gap:4px}.shell-nav a{display:block;padding:8px;border-radius:8px;min-height:44px}.shell-nav a[aria-current=page]{background:var(--primary);color:var(--on-primary);font-weight:700}
main{min-width:0;max-width:100%;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:20px}main h1{font-size:1.8rem;margin:0 0 12px}main h2{font-size:1.2rem;margin-top:24px}.breadcrumb{margin-bottom:16px;color:var(--muted)}
form{display:grid;gap:8px;margin:12px 0;max-width:100%}main form{border:1px solid var(--border);border-radius:8px;padding:12px}
label{display:block;font-size:.9rem}input:not([type=checkbox]):not([type=hidden]),select,textarea{display:block;width:100%;min-width:0;max-width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text);font:inherit;min-height:44px}
button{padding:8px 12px;border-radius:8px;min-height:44px;background:var(--primary);color:var(--on-primary);border:1px solid var(--primary);font:inherit;cursor:pointer;max-width:100%}
.skip-link{position:absolute;left:8px;top:-100px;background:var(--surface);padding:12px;z-index:2}.skip-link:focus{top:8px}
.studio-table{overflow:auto;max-width:100%}.studio-table table{border-collapse:collapse;width:100%}.studio-table th,.studio-table td{border:1px solid var(--border);padding:8px;text-align:left;vertical-align:top}.studio-kanban{display:flex;gap:12px;overflow:auto}.studio-kanban section{min-width:220px;flex:1;border:1px solid var(--border);padding:12px;border-radius:8px}.studio-calendar{display:grid;grid-template-columns:repeat(7,minmax(110px,1fr));gap:4px;overflow:auto}.studio-calendar section{border:1px solid var(--border);padding:6px;min-height:80px}.studio-calendar h2{font-size:.95rem;margin:0}.studio-calendar ul{padding-left:16px}section{max-width:100%;min-width:0}ul{padding-inline-start:24px}svg{max-width:100%}
[hidden]{display:none!important}.workflow-diagram{border:1px solid var(--border);border-radius:10px;overflow:auto;background:var(--canvas);min-height:125px}.workflow-diagram svg{display:block;max-width:none}.workflow-node{fill:var(--surface);stroke:var(--border);stroke-width:1.5}.workflow-start,.workflow-end{stroke:var(--focus);stroke-width:2}.workflow-condition,.workflow-approval{stroke:var(--primary);stroke-width:2}.workflow-line{fill:none;stroke:var(--muted);stroke-width:1.5}.workflow-arrow{fill:var(--muted)}.workflow-type,.workflow-route{fill:var(--muted);font-size:12px}.workflow-title{fill:var(--text);font-weight:700;font-size:14px}.workflow-editor-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:16px}.workflow-items{list-style:none;padding:0;display:grid;gap:8px}.workflow-items li{border:1px solid var(--border);border-radius:8px;padding:10px}.workflow-items li button{margin:4px 4px 0 0}.workflow-items li p{margin:4px 0;color:var(--muted)}pre{white-space:pre-wrap;overflow-wrap:anywhere}button:disabled{opacity:.65;cursor:not-allowed}
@media(max-width:760px){.institution-shell{grid-template-columns:minmax(0,1fr);padding:8px;gap:8px}.shell-header,main,.shell-nav{padding:12px}.shell-nav ul{display:flex;overflow-x:auto;overflow-y:hidden;padding:6px;margin:6px -6px;scrollbar-width:auto}.shell-nav li{flex:0 0 auto}.shell-nav li a{white-space:nowrap;scroll-margin-inline:6px}.shell-nav form{grid-template-columns:minmax(0,1fr) auto;align-items:end;margin:0}.shell-nav p{margin:4px 0 0}.shell-nav p a{padding:8px 0}}
`;
export const institutionStyleHash =
  "'sha256-" + createHash("sha256").update(stylesheet).digest("base64") + "'";

/** @param {string} value */
const escape = (value) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] ?? "",
  );
/** @param {import("@aulentis/database/security/store.mjs").InstitutionalContext} context @param {boolean} [workflowSandbox] */
export function institutionalLinks(context, workflowSandbox = false) {
  return [
    { href: "/auth/context", label: "Panel institucional" },
    { href: "/auth/settings", label: "Preferencias institucionales" },
    ...(context.role === "admin"
      ? [{ href: "/auth/organization", label: "Organigrama" }]
      : []),
    ...(context.role === "admin" && context.mfa
      ? [{ href: "/auth/memberships", label: "Membresías y ámbitos" }]
      : []),
    ...(["admin", "auditor"].includes(context.role)
      ? [
          {
            href: "/api/v1/settings/history",
            label: "Historial de preferencias",
          },
        ]
      : []),
    ...(context.mfa && ["admin", "auditor"].includes(context.role)
      ? [{ href: "/api/v1/audit", label: "Auditoría institucional" }]
      : []),
    ...(context.mfa
      ? [
          { href: "/auth/studio", label: "Studio registros" },
          { href: "/auth/exports", label: "Exportaciones" },
        ]
      : []),
    ...(context.role === "admin" && context.mfa
      ? [
          { href: "/auth/imports", label: "Importaciones Excel" },
          { href: "/auth/formulas", label: "Fórmulas y cálculos" },
          ...(workflowSandbox
            ? [
                { href: "/auth/workflows", label: "Automatizaciones" },
                {
                  href: "/auth/notification-templates",
                  label: "Plantillas de notificaciones",
                },
                { href: "/auth/flow-jobs", label: "Cola de automatización" },
                {
                  href: "/auth/flow-deadlines",
                  label: "Vencimientos y delegaciones",
                },
              ]
            : []),
        ]
      : []),
    ...(workflowSandbox &&
    context.mfa &&
    ["admin", "requester", "reviewer"].includes(context.role)
      ? [
          { href: "/auth/flow-runs", label: "Ejecuciones de flujo" },
          { href: "/auth/flow-tasks", label: "Mi bandeja de tareas" },
          {
            href: "/auth/notification-preferences",
            label: "Preferencias de notificaciones",
          },
        ]
      : []),
    { href: "/api/v1/security-notices", label: "Avisos de seguridad" },
  ];
}
/** Decorate trusted server-generated HTML; no scripts, user HTML or dynamic CSS.
 * @param {string} html @param {import("@aulentis/database/security/store.mjs").InstitutionalContext} context
 * @param {string} current @param {string} [query] */
export function institutionalShell(
  html,
  context,
  current,
  query = "",
  locale = "es-MX",
  workflowSandbox = false,
) {
  const english = locale === "en-US";
  const t = (/** @type {string} */ es, /** @type {string} */ en) =>
    english ? en : es;
  const englishLabels = new Map([
    ["/auth/context", "Institutional dashboard"],
    ["/auth/settings", "Institutional settings"],
    ["/auth/organization", "Organization"],
    ["/auth/memberships", "Memberships and scopes"],
    ["/api/v1/settings/history", "Settings history"],
    ["/api/v1/audit", "Institutional audit"],
    ["/auth/studio", "Studio records"],
    ["/auth/imports", "Excel imports"],
    ["/auth/formulas", "Formulas and calculations"],
    ["/auth/workflows", "Workflows"],
    ["/auth/flow-runs", "Workflow runs"],
    ["/auth/flow-jobs", "Workflow action queue"],
    ["/auth/flow-deadlines", "Vencimientos y delegaciones"],
    ["/auth/flow-tasks", "My tasks"],
    ["/auth/notification-preferences", "Notification preferences"],
    ["/auth/notification-templates", "Notification templates"],
    ["/auth/exports", "Exports"],
    ["/api/v1/security-notices", "Security notices"],
  ]);
  const links = institutionalLinks(context, workflowSandbox).map((link) => ({
    ...link,
    label: english ? (englishLabels.get(link.href) ?? link.label) : link.label,
  }));
  const normalize = (/** @type {string} */ text) =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .trim();
  const filtered = links.filter((link) =>
    normalize(link.label).includes(normalize(query)),
  );
  const campus = context.campuses.find((c) => c.id === context.campus_id);
  const currentLabel =
    links.find((link) => link.href === current)?.label ??
    t("Panel institucional", "Institutional dashboard");
  const navigation = filtered
    .map(
      (link) =>
        '<li><a href="' +
        link.href +
        '"' +
        (link.href === current ? ' aria-current="page"' : "") +
        ">" +
        link.label +
        "</a></li>",
    )
    .join("");
  const header =
    "<style>" +
    stylesheet +
    '</style><a class="skip-link" href="#institution-main">' +
    t("Saltar al contenido", "Skip to content") +
    '</a><header lang="' +
    (english ? "en-US" : "es-MX") +
    '" class="shell-header"><span class="shell-brand">AULENTIS</span><p class="shell-context">' +
    escape(context.institution.name) +
    " · " +
    escape(campus?.name ?? t("Sin campus seleccionado", "No campus selected")) +
    " · " +
    escape(context.role) +
    "</p></header>";
  const sidebar =
    '<aside lang="' +
    (english ? "en-US" : "es-MX") +
    '" class="shell-nav"><nav aria-label="' +
    t("Navegación institucional", "Institutional navigation") +
    '"><form method="get" action="/auth/context"><label>' +
    t("Buscar módulo", "Search module") +
    ' <input type="search" name="navq" maxlength="80" value="' +
    escape(query) +
    '"></label><button>' +
    t("Buscar", "Search") +
    "</button></form>" +
    (navigation
      ? "<ul>" + navigation + "</ul>"
      : '<p role="status">' +
        t("Sin módulos coincidentes.", "No matching modules.") +
        "</p>") +
    '<p><a href="/auth/context">' +
    t("Ver todos los módulos", "View all modules") +
    "</a></p></nav></aside>";
  const breadcrumb =
    '<nav lang="' +
    (english ? "en-US" : "es-MX") +
    '" class="breadcrumb" aria-label="' +
    t("Ruta de navegación", "Breadcrumb") +
    '"><a href="/auth/context">' +
    t("Institución", "Institution") +
    '</a> / <span aria-current="page">' +
    currentLabel +
    "</span></nav>";
  return html
    .replace(
      "<main>",
      () =>
        header +
        '<div class="institution-shell">' +
        sidebar +
        '<main id="institution-main" tabindex="-1">' +
        breadcrumb,
    )
    .replace("</main></html>", "</main></div></html>");
}
