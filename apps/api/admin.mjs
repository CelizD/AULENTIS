import { randomUUID } from "node:crypto";

/** @param {string} value */
export function escape(value) {
  return value.replace(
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
}

/** @param {string} binding */
export function contextField(binding) {
  return (
    '<input type="hidden" name="context_binding" value="' +
    escape(binding) +
    '">'
  );
}

/** @param {import("@aulentis/database/security/store.mjs").InstitutionalContext} context @param {string} binding */
export function renderDashboard(context, binding) {
  const options = context.campuses
    .map(
      (campus) =>
        '<option value="' +
        escape(campus.id) +
        '"' +
        (context.campus_id === campus.id ? " selected" : "") +
        ">" +
        escape(campus.name) +
        "</option>",
    )
    .join("");
  return (
    '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Panel institucional</title><main><h1>' +
    escape(context.institution.name) +
    "</h1><p>Institución: " +
    escape(context.institution.id) +
    " · Rol: " +
    escape(context.role) +
    '</p><form method="post" action="/auth/context/campus">' +
    contextField(binding) +
    '<label>Campus <select name="campus_id"><option value="">Sin seleccionar</option>' +
    options +
    '</select></label><button>Seleccionar campus</button></form><p>La selección no concede permisos. Las funciones administrativas son institucionales.</p><h2>Cambiar institución</h2><form method="post" action="/auth/context/switch">' +
    contextField(binding) +
    '<label>UUID de institución <input name="tenant" required></label><label><input type="checkbox" name="mfa" value="true" checked> MFA</label><button>Reautenticar</button></form><nav aria-label="Administración"><ul><li><a href="/auth/settings">Preferencias institucionales</a></li>' +
    (context.role === "admin"
      ? '<li><a href="/auth/organization">Organigrama</a></li>'
      : "") +
    (context.role === "admin" && context.mfa
      ? '<li><a href="/auth/memberships">Membresías y ámbitos</a></li>'
      : "") +
    (context.role === "admin" || context.role === "auditor"
      ? '<li><a href="/api/v1/settings/history">Historial de preferencias</a></li>'
      : "") +
    (context.mfa && ["admin", "auditor"].includes(context.role)
      ? '<li><a href="/api/v1/audit">Auditoría institucional</a></li>'
      : "") +
    '<li><a href="/api/v1/security-notices">Avisos de seguridad</a></li></ul></nav><form method="post" action="/auth/logout"><button>Cerrar sesión</button></form></main></html>'
  );
}

/** @param {import("@aulentis/database/security/store.mjs").OrganizationTree} tree @param {string} binding */
export function renderOrganizationEditor(tree, binding) {
  const kinds = /** @type {const} */ ([
    "campuses",
    "buildings",
    "departments",
    "positions",
  ]);
  const labels = {
    campuses: "Campus",
    buildings: "Edificio",
    departments: "Departamento",
    positions: "Puesto",
  };
  /** @param {string} name @param {string} caption @param {string|null} selected @param {boolean} optional */
  const select = (name, caption, selected, optional) =>
    "<label>" +
    caption +
    ' <input name="' +
    name +
    '" list="' +
    name +
    '_options" value="' +
    escape(selected ?? "") +
    '"' +
    (optional ? "" : " required") +
    "></label>";
  const lists = Object.entries({
    campus_id: tree.campuses,
    department_id: tree.departments,
    parent_id: tree.departments,
    building_id: tree.buildings,
  })
    .map(
      ([name, rows]) =>
        '<datalist id="' +
        name +
        '_options">' +
        rows
          .map(
            (row) =>
              '<option value="' +
              escape(row.id) +
              '">' +
              escape(row.name) +
              "</option>",
          )
          .join("") +
        "</datalist>",
    )
    .join("");
  return (
    "<section><h2>Administrar estructura</h2><p>La revisión evita sobrescrituras concurrentes. Las bajas conservan historial.</p>" +
    lists +
    kinds
      .map((kind) => {
        /** @param {import("@aulentis/database/security/store.mjs").OrganizationRow|null} row */
        const form = (row) => {
          const id = row?.id ?? randomUUID();
          return (
            '<form method="post" action="/auth/organization/' +
            kind +
            '">' +
            contextField(binding) +
            '<input type="hidden" name="id" value="' +
            escape(id) +
            '">' +
            (row
              ? '<input type="hidden" name="revision" value="' +
                row.revision +
                '">'
              : "") +
            "<fieldset><legend>" +
            (row ? "Editar " + escape(row.name) : "Crear " + labels[kind]) +
            '</legend><label>Nombre <input name="name" maxlength="160" required value="' +
            escape(row?.name ?? "") +
            '"></label><label>Estado <select name="active"><option value="true"' +
            (row?.active !== false ? " selected" : "") +
            '>Activo</option><option value="false"' +
            (row?.active === false ? " selected" : "") +
            ">Inactivo</option></select></label>" +
            (kind === "buildings" || kind === "departments"
              ? select("campus_id", "Campus", row?.campus_id ?? null, false)
              : "") +
            (kind === "departments"
              ? select("parent_id", "Superior", row?.parent_id ?? null, true) +
                select(
                  "building_id",
                  "Edificio",
                  row?.building_id ?? null,
                  true,
                )
              : "") +
            (kind === "positions"
              ? select(
                  "department_id",
                  "Departamento",
                  row?.department_id ?? null,
                  false,
                )
              : "") +
            "<button>Guardar</button></fieldset></form>"
          );
        };
        return (
          "<h3>" +
          labels[kind] +
          "</h3>" +
          form(null) +
          tree[kind].map(form).join("")
        );
      })
      .join("") +
    "</section>"
  );
}
