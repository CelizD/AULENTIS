import {
  notificationEvents,
  notificationChannels,
} from "./notification-policy.mjs";

export const notificationLocales = Object.freeze(["es-MX", "en-US"]);
const catalogue = {
  "workflow.task_pending": {
    scenarios: ["task", "approval"],
    variable: "task_kind",
    "es-MX": [
      "Tarea pendiente",
      "Tienes una {{task_kind}} pendiente.",
      { task: "tarea", approval: "aprobación" },
    ],
    "en-US": [
      "Pending task",
      "You have a pending {{task_kind}}.",
      { task: "task", approval: "approval" },
    ],
  },
  "workflow.run_finished": {
    scenarios: ["completed", "failed", "cancelled"],
    variable: "run_status",
    "es-MX": [
      "Ejecución finalizada",
      "Estado de la ejecución: {{run_status}}.",
      { completed: "completada", failed: "fallida", cancelled: "cancelada" },
    ],
    "en-US": [
      "Run finished",
      "Run status: {{run_status}}.",
      { completed: "completed", failed: "failed", cancelled: "cancelled" },
    ],
  },
  "workflow.notification_requested": {
    scenarios: ["requested"],
    "es-MX": [
      "Aviso de automatización",
      "La automatización solicitó un aviso.",
      {},
    ],
    "en-US": ["Automation notice", "The automation requested a notice.", {}],
  },
};
export const templateScopes = Object.freeze(
  notificationEvents.flatMap(({ event }) =>
    notificationChannels.flatMap((channel) =>
      notificationLocales.map((locale) =>
        Object.freeze({ event, channel, locale }),
      ),
    ),
  ),
);
export function templateScope({ event, channel, locale }) {
  if (
    typeof event !== "string" ||
    !Object.hasOwn(catalogue, event) ||
    !notificationChannels.includes(channel) ||
    !notificationLocales.includes(locale)
  )
    throw new TypeError("Invalid template scope");
  const entry = catalogue[event];
  return {
    variables: ["event_label", ...(entry.variable ? [entry.variable] : [])],
    scenarios: [...entry.scenarios],
  };
}
export function defaultTemplate(scope) {
  templateScope(scope);
  const { event, channel, locale } = scope;
  return {
    event,
    channel,
    locale,
    revision: 0,
    subject: "{{event_label}}",
    body: catalogue[event][locale][1],
  };
}

const token = /\{\{([a-z_]+)\}\}/g;
const unsafeLink =
  /(?:[a-z][a-z0-9+.-]*:\/\/|(?:https?|mailto|javascript|data):|www\.|\/\/|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/iu;
export function validateTemplate(template) {
  const { variables } = templateScope(template);
  for (const [value, max, multiline] of [
    [template.subject, 120, false],
    [template.body, 1200, true],
  ]) {
    if (
      typeof value !== "string" ||
      !value.trim() ||
      [...value].length > max ||
      /[<>]/u.test(value) ||
      /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(
        multiline ? value.replaceAll("\n", "") : value,
      ) ||
      unsafeLink.test(value)
    )
      throw new TypeError("Invalid template text");
    for (const match of value.matchAll(token))
      if (!variables.includes(match[1]))
        throw new TypeError("Unknown template variable");
    if (/[{}]/u.test(value.replace(token, "")))
      throw new TypeError("Invalid template syntax");
  }
}
const htmlEscape = (s) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

// Only closed, synthetic scenario enums; never evaluate code or interpolate caller data.
export function renderTemplate(template, scenario) {
  validateTemplate(template);
  const { scenarios } = templateScope(template);
  if (!scenarios.includes(scenario))
    throw new TypeError("Invalid template scenario");
  const entry = catalogue[template.event];
  const [label, , localized] = entry[template.locale];
  const values = {
    event_label: label,
    ...(entry.variable ? { [entry.variable]: localized[scenario] } : {}),
  };
  const render = (v) => v.replace(token, (_, name) => values[name]);
  const subject = render(template.subject),
    text = render(template.body);
  if ([...subject].length > 240 || [...text].length > 2400)
    throw new TypeError("Rendered template exceeds limits");
  return {
    subject,
    text,
    html: "<p>" + htmlEscape(text).replaceAll("\n", "<br>") + "</p>",
  };
}
