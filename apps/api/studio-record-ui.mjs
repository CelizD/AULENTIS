import { escape } from "./admin.mjs";
import { randomUUID } from "node:crypto";
/** @typedef {import("@aulentis/database/security/studio-records.mjs").StudioRecord} Row */
/** @typedef {import("@aulentis/database/security/studio-records.mjs").RecordList} List */
/** @typedef {import("@aulentis/database/security/studio-records.mjs").RecordDetail} Detail */
/** @param {unknown} value */
const show = (value) =>
  escape(
    value === undefined || value === null
      ? "—"
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value),
  );
/** @param {string} title @param {string} body */
const document = (title, body) =>
  '<!doctype html><html lang="es-MX"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
  escape(title) +
  "</title><main><h1>" +
  escape(title) +
  "</h1>" +
  body +
  "</main></html>";
/** @param {string} path @param {string} binding @param {number} revision @param {Record<string,unknown>} values */
function editor(path, binding, revision, values) {
  return (
    '<form method="post" action="' +
    escape(path + "/save") +
    '"><input type="hidden" name="context_binding" value="' +
    escape(binding) +
    '"><input type="hidden" name="expectedRevision" value="' +
    revision +
    '"><label>Valores JSON (según esquema)<textarea name="values" rows="8" maxlength="100000" required>' +
    show(JSON.stringify(values, null, 2)) +
    "</textarea></label><button>Guardar registro</button></form>"
  );
}
/** @param {string} path @param {Row} row */
const link = (path, row) =>
  '<a href="' +
  escape(path + "/" + row.record_id) +
  '">' +
  escape(row.record_id.slice(0, 8)) +
  " · r" +
  row.revision +
  "</a>";
/** @param {string} path @param {List} data @param {Record<string,string>} query @param {string} binding */
export function renderRecordList(path, data, query, binding) {
  const fields = data.schema.sections.flatMap((s) =>
    s.fields.map((r) => r.field),
  );
  const row = (/** @type {Row} */ r) =>
    "<li>" +
    link(path, r) +
    " — " +
    fields
      .map((f) => escape(f.label) + ": " + show(r.values_json[f.key]))
      .join(" · ") +
    "</li>";
  const table =
    "<table><caption>Registros de esta página</caption><thead><tr><th>Registro</th>" +
    fields.map((f) => '<th scope="col">' + escape(f.label) + "</th>").join("") +
    "</tr></thead><tbody>" +
    data.items
      .map(
        (r) =>
          '<tr><th scope="row">' +
          link(path, r) +
          "</th>" +
          fields
            .map((f) => "<td>" + show(r.values_json[f.key]) + "</td>")
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table>";
  const groups = data.groups
    .map(
      (g) =>
        "<section><h2>" +
        escape(g.label) +
        "</h2><ul>" +
        g.items.map(row).join("") +
        "</ul></section>",
    )
    .join("");
  const month = query.month;
  let calendar = groups;
  if (data.view === "calendar" && month && data.groupField) {
    const [, mon] = month.split("-").map(Number);
    const first = new Date(month + "-01T00:00:00Z");
    const last = new Date(first);
    last.setUTCMonth(mon);
    last.setUTCDate(0);
    const offset = (first.getUTCDay() + 6) % 7;
    calendar =
      '<div class="studio-calendar" aria-label="Calendario mensual">' +
      ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
        .map((d) => "<strong>" + d + "</strong>")
        .join("") +
      Array.from({ length: offset }, () => "<div></div>").join("") +
      Array.from({ length: last.getUTCDate() }, (_, i) => {
        const date = month + "-" + String(i + 1).padStart(2, "0");
        const group = data.groups.find((g) => g.key === date);
        return (
          "<section><h2>" +
          escape(date) +
          "</h2><ul>" +
          (group?.items ?? []).map(row).join("") +
          "</ul></section>"
        );
      }).join("") +
      "</div>";
  }
  const select = (
    /** @type {string} */ name,
    /** @type {{key:string,label:string}[]} */ options,
  ) =>
    '<select name="' +
    name +
    '"><option value="">Automático / ninguno</option>' +
    options
      .map(
        (f) =>
          '<option value="' +
          escape(f.key) +
          '"' +
          (query[name] === f.key ? " selected" : "") +
          ">" +
          escape(f.label) +
          "</option>",
      )
      .join("") +
    "</select>";
  const filter =
    '<form method="get" action="' +
    escape(path) +
    '"><label>Vista<select name="view">' +
    ["table", "kanban", "calendar"]
      .map(
        (v) =>
          "<option" +
          (data.view === v ? " selected" : "") +
          ' value="' +
          v +
          '">' +
          ({ table: "Tabla", kanban: "Kanban", calendar: "Calendario" }[v] ??
            v) +
          "</option>",
      )
      .join("") +
    '</select></label><label>Buscar<input name="q" maxlength="100" value="' +
    show(query.q ?? "") +
    '"></label><label>Campo de filtro' +
    select(
      "field",
      fields.filter((f) => !["money", "attachment"].includes(f.type)),
    ) +
    '</label><label>Valor exacto<input name="value" maxlength="2000" value="' +
    show(query.value ?? "") +
    '"></label><label>Agrupar (enum o fecha)' +
    select(
      "group",
      fields.filter((f) => ["enum", "date"].includes(f.type)),
    ) +
    '</label><label>Mes calendario (YYYY-MM)<input name="month" pattern="[0-9]{4}-[0-9]{2}" value="' +
    show(query.month ?? "") +
    '"></label><button>Aplicar filtros</button></form>';
  const next = data.nextAfter
    ? '<p><a href="' +
      escape(
        path + "?" + new URLSearchParams({ ...query, after: data.nextAfter }),
      ) +
      '">Página siguiente</a></p>'
    : "";
  const content =
    (data.items.length === 0 ? '<p role="status">No hay registros.</p>' : "") +
    (data.view === "table"
      ? '<div class="studio-table" tabindex="0">' + table + "</div>"
      : data.view === "kanban"
        ? '<div class="studio-kanban" tabindex="0">' + groups + "</div>"
        : calendar || "<p>Sin grupos.</p>");
  const create =
    data.active && data.canCreate
      ? "<h2>Nuevo registro</h2><p>Campos: " +
        fields
          .map((f) => escape(f.key) + " (" + escape(f.type) + ")")
          .join(", ") +
        "</p>" +
        editor(path + "/" + randomUUID(), binding, 0, {})
      : "<p>No se permite crear registros.</p>";
  const exportLink = data.canExport
    ? '<p><a href="' +
      escape(
        path.replace("/auth/", "/api/v1/") +
          "?" +
          new URLSearchParams({ ...query, export: "1" }),
      ) +
      '">Exportar esta página (JSON)</a></p><p><a href="/auth/exports?entity=' +
      escape(data.schema.entityId) +
      '">Exportar CSV o Excel</a></p>'
    : "";
  return document(
    data.schema.name,
    filter + exportLink + content + next + create,
  );
}
/** @param {string} path @param {Detail} data @param {string} binding */
export function renderRecordDetail(path, data, binding) {
  const r = data.current;
  const history =
    "<h2>Historial</h2><ol>" +
    data.history
      .map(
        (h) =>
          "<li>Revisión " +
          h.revision +
          " · esquema " +
          h.schema_revision +
          " · " +
          show(h.created_at) +
          " · " +
          (h.deleted ? "Eliminado" : "Guardado") +
          "<pre>" +
          show(h.values_json) +
          "</pre></li>",
      )
      .join("") +
    "</ol>" +
    (data.nextBefore
      ? '<a href="' +
        escape(path + "?before=" + data.nextBefore) +
        '">Historial anterior</a>'
      : "");
  return document(
    "Registro " + r.record_id.slice(0, 8),
    "<p>Esquema publicado " +
      r.schema_revision +
      '</p><p><a href="' +
      escape(path.slice(0, path.lastIndexOf("/"))) +
      '">Volver a registros</a></p><pre>' +
      show(r.values_json) +
      "</pre>" +
      (r.deleted
        ? "<p>Eliminado lógicamente.</p>"
        : (data.writableFields.length
            ? editor(
                path,
                binding,
                r.revision,
                Object.fromEntries(
                  Object.entries(r.values_json).filter(([k]) =>
                    data.writableFields.includes(k),
                  ),
                ),
              )
            : "") +
          (data.canDelete
            ? '<form method="post" action="' +
              escape(path + "/delete") +
              '"><input type="hidden" name="context_binding" value="' +
              escape(binding) +
              '"><input type="hidden" name="expectedRevision" value="' +
              r.revision +
              '"><button>Eliminar lógicamente</button></form>'
            : "")) +
      history,
  );
}
/** @param {{items:{entity_id:string,revision:number,name:string}[],nextAfter:string|null}} catalog */
export function renderRecordCatalog(catalog) {
  return document(
    "Studio — registros",
    "<ul>" +
      catalog.items
        .map(
          (row) =>
            '<li><a href="/auth/studio/entities/' +
            escape(row.entity_id) +
            '/records">' +
            escape(row.name) +
            "</a> · esquema " +
            row.revision +
            "</li>",
        )
        .join("") +
      "</ul>" +
      (catalog.items.length ? "" : "<p>Sin entidades publicadas.</p>") +
      (catalog.nextAfter
        ? '<a href="/auth/studio?after=' +
          escape(catalog.nextAfter) +
          '">Página siguiente</a>'
        : ""),
  );
}
