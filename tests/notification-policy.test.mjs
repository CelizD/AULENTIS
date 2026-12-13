import test from "node:test";
import assert from "node:assert/strict";
import {
  effectiveNotificationPreference,
  notificationEvents,
  planNotificationAudience,
} from "../packages/domain/notification-policy.mjs";
test("F10.01 closed catalogue and conservative defaults, no mandatory overrides", () => {
  assert.equal(notificationEvents.length, 3);
  assert.ok(notificationEvents.every((e) => e.mandatory === false));
  assert.deepEqual(effectiveNotificationPreference("in_app"), {
    enabled: true,
    revision: 0,
  });
  assert.deepEqual(effectiveNotificationPreference("email"), {
    enabled: false,
    revision: 0,
  });
  assert.throws(() => effectiveNotificationPreference("sms"), TypeError);
  assert.throws(() => planNotificationAudience("other", [], []), TypeError);
});
test("F10.01 audience deduplication, opt-out and opt-in only for authorized candidates", () => {
  const event = "workflow.task_pending",
    a = { subject: "synthetic-a", revision: 1 },
    b = { subject: "synthetic-b", revision: 3 };
  const p = [
    {
      subject: a.subject,
      event_type: event,
      channel: "in_app",
      enabled: false,
      revision: 1,
    },
    {
      subject: a.subject,
      event_type: event,
      channel: "email",
      enabled: true,
      revision: 2,
    },
    {
      subject: "outside",
      event_type: event,
      channel: "email",
      enabled: true,
      revision: 1,
    },
    {
      subject: b.subject,
      event_type: "workflow.run_finished",
      channel: "in_app",
      enabled: false,
      revision: 1,
    },
  ];
  assert.deepEqual(planNotificationAudience(event, [b, a, a], p), [
    {
      subject: a.subject,
      membershipRevision: 1,
      channel: "email",
      preferenceRevision: 2,
    },
    {
      subject: b.subject,
      membershipRevision: 3,
      channel: "in_app",
      preferenceRevision: 0,
    },
  ]);
  assert.deepEqual(planNotificationAudience(event, [], p), []);
  assert.throws(
    () => planNotificationAudience(event, [a, { ...a, revision: 2 }], p),
    TypeError,
  );
});
