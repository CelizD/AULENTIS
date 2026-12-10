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

/** @param {string} locale @param {string} es @param {string} en */
export function copy(locale, es, en) {
  return locale === "en-US" ? en : es;
}

/** @param {string} locale */
export function documentLanguage(locale) {
  return locale === "en-US" ? "en-US" : "es-MX";
}

/** @param {import("@aulentis/database/security/store.mjs").InstitutionalContext} context @param {string} binding @param {string} [locale] */
export function renderDashboard(context, binding, locale = "es-MX") {
  const t = (/** @type {string} */ es, /** @type {string} */ en) =>
    copy(locale, es, en);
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
  const title = t("Panel institucional", "Institutional dashboard");
  const campus = t("Campus", "Campus");
  const noCampus = t("Sin seleccionar", "Not selected");
  const selectCampus = t("Seleccionar campus", "Select campus");
  const institution = t("Institución", "Institution");
  const role = t("Rol", "Role");
  const notice = t(
    "La selección no concede permisos. Las funciones administrativas son institucionales.",
    "Selection does not grant permissions. Administrative functions are institution-wide.",
  );
  const switchTitle = t("Cambiar institución", "Switch institution");
  const uuidLabel = t("UUID de institución", "Institution UUID");
  const reauthenticate = t("Reautenticar", "Reauthenticate");
  const logout = t("Cerrar sesión", "Sign out");
  return `<!doctype html><html lang="${documentLanguage(locale)}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><main><h1>${escape(context.institution.name)}</h1><p>${institution}: ${escape(context.institution.id)} · ${role}: ${escape(context.role)}</p><form method="post" action="/auth/context/campus">${contextField(binding)}<label>${campus} <select name="campus_id"><option value="">${noCampus}</option>${options}</select></label><button>${selectCampus}</button></form><p>${notice}</p><h2>${switchTitle}</h2><form method="post" action="/auth/context/switch">${contextField(binding)}<label>${uuidLabel} <input name="tenant" required></label><label><input type="checkbox" name="mfa" value="true" checked> MFA</label><button>${reauthenticate}</button></form><form method="post" action="/auth/logout"><button>${logout}</button></form></main></html>`;
}

/** @param {import("@aulentis/database/security/store.mjs").OrganizationTree} tree @param {string} binding @param {string} [locale] */
export function renderOrganizationEditor(tree, binding, locale = "es-MX") {
  const t = (/** @type {string} */ es, /** @type {string} */ en) =>
    copy(locale, es, en);
  const kinds = /** @type {const} */ ([
    "campuses",
    "buildings",
    "departments",
    "positions",
  ]);
  const labels = {
    campuses: t("Campus", "Campus"),
    buildings: t("Edificio", "Building"),
    departments: t("Departamento", "Department"),
    positions: t("Puesto", "Position"),
  };
  /** @param {string} name @param {string} caption @param {string|null} selected @param {boolean} optional */
  const select = (name, caption, selected, optional) =>
    `<label>${caption} <input name="${name}" list="${name}_options" value="${escape(selected ?? "")}"${optional ? "" : " required"}></label>`;
  const lists = Object.entries({
    campus_id: tree.campuses,
    department_id: tree.departments,
    parent_id: tree.departments,
    building_id: tree.buildings,
  })
    .map(([name, rows]) => {
      const options = rows
        .map(
          (row) =>
            `<option value="${escape(row.id)}">${escape(row.name)}</option>`,
        )
        .join("");
      return `<datalist id="${name}_options">${options}</datalist>`;
    })
    .join("");
  const sections = kinds
    .map((kind) => {
      /** @param {import("@aulentis/database/security/store.mjs").OrganizationRow|null} row */
      const form = (row) => {
        const id = row?.id ?? randomUUID();
        const revision = row
          ? `<input type="hidden" name="revision" value="${row.revision}">`
          : "";
        const legend = row
          ? t("Editar ", "Edit ") + escape(row.name)
          : t("Crear ", "Create ") + labels[kind];
        const campus =
          kind === "buildings" || kind === "departments"
            ? select(
                "campus_id",
                labels.campuses,
                row?.campus_id ?? null,
                false,
              )
            : "";
        const parent =
          kind === "departments"
            ? select(
                "parent_id",
                t("Superior", "Parent department"),
                row?.parent_id ?? null,
                true,
              ) +
              select(
                "building_id",
                labels.buildings,
                row?.building_id ?? null,
                true,
              )
            : "";
        const department =
          kind === "positions"
            ? select(
                "department_id",
                labels.departments,
                row?.department_id ?? null,
                false,
              )
            : "";
        const active = row?.active !== false;
        const activeOption = active ? " selected" : "";
        const inactiveOption = active ? "" : " selected";
        const nameLabel = t("Nombre", "Name");
        const statusLabel = t("Estado", "Status");
        const activeLabel = t("Activo", "Active");
        const inactiveLabel = t("Inactivo", "Inactive");
        const saveLabel = t("Guardar", "Save");
        return `<form method="post" action="/auth/organization/${kind}">${contextField(binding)}<input type="hidden" name="id" value="${escape(id)}">${revision}<fieldset><legend>${legend}</legend><label>${nameLabel} <input name="name" maxlength="160" required value="${escape(row?.name ?? "")}"></label><label>${statusLabel} <select name="active"><option value="true"${activeOption}>${activeLabel}</option><option value="false"${inactiveOption}>${inactiveLabel}</option></select></label>${campus}${parent}${department}<button>${saveLabel}</button></fieldset></form>`;
      };
      return `<h3>${labels[kind]}</h3>${form(null)}${tree[kind].map(form).join("")}`;
    })
    .join("");
  const title = t("Administrar estructura", "Manage organization");
  const notice = t(
    "La revisión evita sobrescrituras concurrentes. Las bajas conservan historial.",
    "Revision checks prevent concurrent overwrites. Deactivation preserves history.",
  );
  return `<section><h2>${title}</h2><p>${notice}</p>${lists}${sections}</section>`;
}
