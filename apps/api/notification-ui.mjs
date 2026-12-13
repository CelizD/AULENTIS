import { escape, contextField } from "./admin.mjs";

/** @param {import("@aulentis/database/security/store.mjs").NotificationPreferences} result @param {string} binding */
export function renderNotificationPreferences(result, binding) {
  return `<main><h1>Preferencias de notificaciones</h1><p>Configura los avisos de automatizaciones. Sandbox: no se envían correos ni mensajes reales.</p>${result.events
    .map(
      (event) =>
        `<section><h2>${escape(event.label)}</h2>${result.preferences
          .filter((p) => p.event === event.event)
          .map((p) => {
            const channel =
              p.channel === "in_app" ? "Centro de notificaciones" : "Correo";
            const payload = {
              event: p.event,
              channel: p.channel,
              expectedRevision: p.revision,
              enabled: !p.enabled,
            };
            return `<form method="post" action="/auth/notification-preferences">${contextField(binding)}<input type="hidden" name="payload" value="${escape(JSON.stringify(payload))}"><p>${channel}: ${p.enabled ? "Activado" : "Desactivado"}</p><button>${p.enabled ? "Desactivar" : "Activar"} ${channel.toLowerCase()}</button></form>`;
          })
          .join("")}</section>`,
    )
    .join("")}</main>`;
}
