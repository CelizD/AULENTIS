// F10.01 closed catalogue. This is planning only, not a delivery provider.
export const notificationEvents = Object.freeze([
  Object.freeze({
    event: "workflow.task_pending",
    label: "Tarea pendiente",
    source: "workflow_task",
    audience: "effective_assignee",
    mandatory: false,
  }),
  Object.freeze({
    event: "workflow.run_finished",
    label: "Ejecución finalizada",
    source: "workflow_run",
    audience: "requester",
    mandatory: false,
  }),
  Object.freeze({
    event: "workflow.notification_requested",
    label: "Aviso solicitado por automatización",
    source: "workflow_action_effect",
    audience: "requester",
    mandatory: false,
  }),
]);
export const notificationChannels = Object.freeze(["in_app", "email"]);
export const notificationEvent = (event) =>
  notificationEvents.find((entry) => entry.event === event);

export function effectiveNotificationPreference(channel, saved) {
  if (!notificationChannels.includes(channel))
    throw new TypeError("Unknown notification channel");
  return saved
    ? { enabled: saved.enabled, revision: saved.revision }
    : { enabled: channel === "in_app", revision: 0 };
}

// Candidates must already be authorized by the authoritative source and tenant.
export function planNotificationAudience(event, candidates, preferences) {
  if (!notificationEvent(event))
    throw new TypeError("Unknown notification event");
  const unique = new Map();
  for (const candidate of candidates) {
    const previous = unique.get(candidate.subject);
    // Fail closed if two snapshots disagree on membership revision.
    if (previous && previous.revision !== candidate.revision)
      throw new TypeError("Conflicting audience snapshot");
    unique.set(candidate.subject, candidate);
  }
  return [...unique.values()]
    .sort((a, b) => a.subject.localeCompare(b.subject, "en"))
    .flatMap((candidate) =>
      notificationChannels.flatMap((channel) => {
        const saved = preferences.find(
          (p) =>
            p.subject === candidate.subject &&
            p.event_type === event &&
            p.channel === channel,
        );
        const effective = effectiveNotificationPreference(channel, saved);
        return effective.enabled
          ? [
              {
                subject: candidate.subject,
                membershipRevision: candidate.revision,
                channel,
                preferenceRevision: effective.revision,
              },
            ]
          : [];
      }),
    );
}
