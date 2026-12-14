import { escape, contextField } from "./admin.mjs";
/** @typedef {import("@aulentis/database/security/store.mjs").NotificationTemplateDetail} Detail */
const root = "/auth/notification-templates";
/** @param {Detail} value */
const path = (value) =>
  root +
  "/" +
  [value.event, value.channel, value.locale, value.revision].join("/");
/** @param {Detail[]} templates */
export function renderTemplateIndex(templates) {
  return (
    "<main><h1>Plantillas de notificaciones</h1><p>Sandbox: personaliza versiones por evento, canal e idioma. No se envían mensajes.</p><table><thead><tr><th>Evento</th><th>Canal</th><th>Idioma</th><th>Versión</th></tr></thead><tbody>" +
    templates
      .map(
        (t) =>
          "<tr><td>" +
          escape(t.event) +
          "</td><td>" +
          escape(t.channel) +
          "</td><td>" +
          escape(t.locale) +
          '</td><td><a href="' +
          escape(path(t)) +
          '">Editar v' +
          t.revision +
          "</a></td></tr>",
      )
      .join("") +
    "</tbody></table></main>"
  );
}
/** @param {Detail} value @param {string} binding @param {boolean} editable @param {import("@aulentis/database/security/store.mjs").NotificationTemplatePreview} [preview] */
export function renderTemplateEditor(value, binding, editable, preview) {
  const title = escape(
    value.event + " · " + value.channel + " · " + value.locale,
  );
  const previous =
    value.revision > 0
      ? '<p><a href="' +
        escape(path({ ...value, revision: value.revision - 1 })) +
        '">Ver revisión anterior</a></p>'
      : "";
  const hidden = ["event", "channel", "locale"]
    .map(
      (k) =>
        '<input type="hidden" name="' +
        k +
        '" value="' +
        escape(value[/** @type {"event"|"channel"|"locale"} */ (k)]) +
        '">',
    )
    .join("");
  const article = preview
    ? "<section><h2>Vista previa sintética</h2><h3>" +
      escape(preview.subject) +
      "</h3><p>" +
      escape(preview.text).replaceAll("\n", "<br>") +
      "</p><p>Sin entrega ni cambios guardados.</p></section>"
    : "";
  return (
    "<main><h1>" +
    title +
    '</h1><p><a href="' +
    root +
    '">Todas las plantillas</a></p><p>Revisión base ' +
    value.revision +
    (editable ? " (edición)" : " (histórica, solo lectura)") +
    "</p>" +
    previous +
    article +
    (editable
      ? "<p>Variables permitidas: " +
        value.variables.map((v) => escape("{{" + v + "}}")).join(", ") +
        '. Texto sin HTML ni URLs.</p><form method="post" action="' +
        root +
        '">' +
        contextField(binding) +
        hidden +
        '<input type="hidden" name="expectedRevision" value="' +
        value.revision +
        '"><label>Asunto <input name="subject" required maxlength="120" value="' +
        escape(value.subject) +
        '"></label><label>Contenido <textarea name="body" required maxlength="1200" rows="8">' +
        escape(value.body) +
        '</textarea></label><label>Escenario sintético <select name="scenario">' +
        value.scenarios
          .map(
            (s) =>
              '<option value="' +
              escape(s) +
              '"' +
              (preview?.scenario === s ? " selected" : "") +
              ">" +
              escape(s) +
              "</option>",
          )
          .join("") +
        '</select></label><button name="operation" value="preview">Vista previa</button><button name="operation" value="save">Guardar nueva versión</button></form>'
      : "<h2>" +
        escape(value.subject) +
        "</h2><p>" +
        escape(value.body).replaceAll("\n", "<br>") +
        "</p>") +
    "</main>"
  );
}
