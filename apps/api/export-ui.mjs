import { randomUUID } from "node:crypto";
import { escape, contextField } from "./admin.mjs";

/** @param {string} title @param {string} body */
const document = (title, body) =>
  '<!doctype html><html lang="es-MX"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
  escape(title) +
  "</title><main><h1>" +
  escape(title) +
  "</h1>" +
  body +
  "</main></html>";

/** @param {{entity_id:string,name:string}[]} entities @param {string} binding @param {string|null} selected */
export function renderExports(entities, binding, selected) {
  if (!entities.length)
    return document(
      "Exportaciones",
      "<p>No hay entidades activas con permiso de exportación.</p>",
    );
  const options = entities
    .map(
      (e) =>
        '<option value="' +
        escape(e.entity_id) +
        '"' +
        (e.entity_id === selected ? " selected" : "") +
        ">" +
        escape(e.name) +
        "</option>",
    )
    .join("");
  return document(
    "Exportar registros",
    "<p>Exporta hasta 100 registros activos. Si el resultado excede el límite, aplica un filtro. Solo campos escalares autorizados; no se incluyen adjuntos ni relaciones.</p>" +
      '<form method="post" action="/auth/exports">' +
      contextField(binding) +
      '<input type="hidden" name="idempotencyKey" value="' +
      randomUUID() +
      '">' +
      '<label>Entidad<select name="entityId" required>' +
      options +
      "</select></label>" +
      '<label>Formato<select name="format"><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (.csv)</option></select></label>' +
      '<label>Configuración regional<select name="locale"><option value="es-MX">México (es-MX)</option><option value="en-US">Estados Unidos (en-US)</option></select></label>' +
      "<p>Formato de intercambio: fecha ISO, punto decimal sin separadores de miles, moneda indicada en encabezados.</p>" +
      '<label>Buscar texto<input name="q" maxlength="100"></label><label>Clave de campo para filtro exacto<input name="field" maxlength="64" placeholder="codigo"></label><label>Valor exacto<input name="value" maxlength="2000"></label><button>Solicitar exportación</button></form>',
  );
}

/** @param {import("@aulentis/database/security/store.mjs").ExportJob} job @param {string} binding */
export function renderExportJob(job, binding) {
  const state = {
    queued: "En espera del worker",
    ready: "Archivo disponible",
    failed: "No se pudo generar",
    expired: "Caducado",
  }[job.state];
  const path = "/auth/exports/" + job.id;
  const action =
    job.state === "ready"
      ? '<form method="post" action="' +
        escape(path + "/download") +
        '">' +
        contextField(binding) +
        "<button>Descargar " +
        escape(job.format.toUpperCase()) +
        "</button></form>"
      : job.state === "queued"
        ? '<p>El worker de exportación debe estar activo en este entorno.</p><p><a href="' +
          escape(path) +
          '">Actualizar estado</a></p>'
        : "<p>Solicita otra exportación si los registros o los permisos cambiaron.</p>";
  return document(
    "Estado de exportación",
    '<p role="status">' +
      escape(state) +
      "</p><dl><dt>Formato</dt><dd>" +
      escape(job.format.toUpperCase()) +
      "</dd><dt>Registros</dt><dd>" +
      job.row_count +
      "</dd><dt>Campos</dt><dd>" +
      escape(job.fields.join(", ")) +
      "</dd><dt>Caduca</dt><dd>" +
      escape(new Date(job.expires_at).toISOString()) +
      "</dd></dl>" +
      action +
      '<p><a href="/auth/exports">Nueva exportación</a></p>',
  );
}
