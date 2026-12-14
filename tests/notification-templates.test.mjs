import test from "node:test";
import assert from "node:assert/strict";
import {
  templateScopes,
  templateScope,
  defaultTemplate,
  renderTemplate,
  validateTemplate,
} from "../packages/domain/notification-templates.mjs";
const scope = {
  event: "workflow.task_pending",
  channel: "email",
  locale: "es-MX",
};
const fixture = defaultTemplate(scope);
test("all 12 default templates render all closed scenarios", () => {
  assert.equal(templateScopes.length, 12);
  for (const s of templateScopes) {
    const t = defaultTemplate(s);
    assert.equal(t.revision, 0);
    for (const scenario of templateScope(s).scenarios) {
      const output = renderTemplate(t, scenario);
      assert.ok(output.subject && output.text);
      assert.doesNotMatch(output.html, /[{}]|<a\b|<script/);
    }
  }
});
test("localized task and terminal states are distinct", () => {
  assert.equal(
    renderTemplate(fixture, "approval").text,
    "Tienes una aprobación pendiente.",
  );
  assert.equal(
    renderTemplate(defaultTemplate({ ...scope, locale: "en-US" }), "approval")
      .text,
    "You have a pending approval.",
  );
  const run = defaultTemplate({ ...scope, event: "workflow.run_finished" });
  assert.equal(
    renderTemplate(run, "cancelled").text,
    "Estado de la ejecución: cancelada.",
  );
  assert.equal(
    renderTemplate(run, "failed").text,
    "Estado de la ejecución: fallida.",
  );
});
test("HTML is fixed and escapes text rather than interpreting it", () => {
  const content = { ...fixture, body: "A & B \"Q\" 'S'\n{{task_kind}}" };
  assert.deepEqual(renderTemplate(content, "task"), {
    subject: "Tarea pendiente",
    text: "A & B \"Q\" 'S'\ntarea",
    html: "<p>A &amp; B &quot;Q&quot; &#39;S&#39;<br>tarea</p>",
  });
  assert.equal(
    renderTemplate({ ...fixture, body: "&lt;script&gt;" }, "task").html,
    "<p>&amp;lt;script&amp;gt;</p>",
  );
});
test("unknown, cross-event and malformed tokens rejected", () => {
  for (const body of [
    "{{recipient}}",
    "{{run_status}}",
    "{{task_kind}",
    "{{ task_kind }}",
    "{{{task_kind}}}",
    "{{constructor}}",
    "{{__proto__}}",
    "{}",
  ])
    assert.throws(() => validateTemplate({ ...fixture, body }), TypeError);
});
test("markup, links, controls, blank, and excess input rejected", () => {
  for (const body of [
    "<script>alert(1)</script>",
    '<a href="https://example.invalid">x</a>',
    "https://example.invalid",
    "javascript:alert(1)",
    "//bad.invalid",
    "www.bad.invalid",
    "mailto:a@b.invalid",
    "x@y.invalid",
    "ftp://example.invalid",
    "line\r\nnext",
    "bad\u202e",
    "\u0000",
    " ",
    "x".repeat(1201),
  ])
    assert.throws(() => validateTemplate({ ...fixture, body }), TypeError);
  for (const subject of [
    "bad\nheader",
    "bad\rBcc:",
    "bad\u2028header",
    "x".repeat(121),
  ])
    assert.throws(() => validateTemplate({ ...fixture, subject }), TypeError);
});
test("invalid scope and fixture fail closed", () => {
  for (const s of [
    { ...scope, event: ["workflow.task_pending"] },
    { ...scope, event: "constructor" },
    { ...scope, channel: "sms" },
    { ...scope, locale: "es" },
  ])
    assert.throws(() => defaultTemplate(s), TypeError);
  for (const scenario of ["completed", {}, null, "constructor"])
    assert.throws(() => renderTemplate(fixture, scenario), TypeError);
  assert.throws(
    () =>
      renderTemplate(
        {
          ...fixture,
          event: "workflow.notification_requested",
          locale: "en-US",
          body: "x".repeat(1201),
        },
        "requested",
      ),
    TypeError,
  );
});
