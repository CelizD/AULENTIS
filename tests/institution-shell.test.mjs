import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { institutionalLinks, institutionalShell, institutionStyleHash } from "../apps/api/institution-shell.mjs";
import { renderDashboard } from "../apps/api/admin.mjs";

const base = { institution: { id: "synthetic", name: "<script>fake</script>" }, campuses: [{ id: "campus-a", name: "Campus <A>" }], campus_id: "campus-a", role: "admin", mfa: true };
test("AT-F05.04: navigation only uses authorized modules and search never adds links", () => {
  const hrefs = context => institutionalLinks(context).map(link => link.href);
  assert.ok(hrefs(base).includes("/auth/memberships"));
  assert.ok(!hrefs({ ...base, mfa: false }).includes("/auth/memberships"));
  for (const role of ["requester", "designer", "reviewer", "auditor"]) {
    assert.ok(!hrefs({ ...base, role }).includes("/auth/organization"));
    assert.ok(!hrefs({ ...base, role }).includes("/auth/memberships"));
  }
  const filtered = institutionalShell(renderDashboard(base, "binding"), base, "/auth/context", "membresias");
  assert.match(filtered, /href="\/auth\/memberships"/);
  assert.doesNotMatch(filtered, /href="\/auth\/organization"/);
});
test("AT-F05.04: CSP exact static stylesheet and HTML escape, selected context binding preserved", () => {
  const page = institutionalShell(renderDashboard(base, "binding"), base, "/auth/context", "<script>");
  assert.doesNotMatch(page, /<script>/);
  assert.match(page, /&lt;script&gt;/);
  assert.match(page, /Campus &lt;A&gt;/);
  assert.match(page, /name="context_binding" value="binding"/);
  assert.match(page, /id="institution-main"/);
  const css = page.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.equal(institutionStyleHash, "'sha256-" + createHash("sha256").update(css).digest("base64") + "'");
  assert.doesNotMatch(css, /<script>|@import|url\(/);
});
