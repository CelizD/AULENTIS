import test from "node:test";
import assert from "node:assert/strict";
import {
  renderDashboard,
  renderOrganizationEditor,
} from "../apps/api/admin.mjs";

test("AT-F05.05 dashboard language changes labels, not identifiers or institution data", () => {
  const context = {
    institution: { id: "institution-a", name: "Institución & Campus" },
    role: "admin",
    campus_id: "campus-a",
    campuses: [{ id: "campus-a", name: "Campus <Norte>" }],
  };
  const es = renderDashboard(context, "binding", "es-MX");
  const en = renderDashboard(context, "binding", "en-US");
  assert.match(es, /<html lang="es-MX">/);
  assert.match(en, /<html lang="en-US">/);
  assert.match(es, /Seleccionar campus/);
  assert.match(en, /Select campus/);
  for (const html of [es, en]) {
    assert.match(html, /Institución &amp; Campus/);
    assert.match(html, /Campus &lt;Norte&gt;/);
    assert.match(html, /<option value="campus-a" selected>/);
    assert.match(html, /name="context_binding" value="binding"/);
    assert.match(html, /action="\/auth\/context\/campus"/);
  }
});

test("AT-F05.05 editor preserves entity values and mutation contract in both locales", () => {
  const tree = {
    campuses: [
      { id: "campus-a", name: "Nombre <ficticio>", active: true, revision: 3 },
    ],
    buildings: [],
    departments: [],
    positions: [],
  };
  const en = renderOrganizationEditor(tree, "binding", "en-US");
  const es = renderOrganizationEditor(tree, "binding", "es-MX");
  assert.match(en, /Manage organization/);
  assert.match(en, /Edit Nombre &lt;ficticio&gt;/);
  assert.match(es, /Administrar estructura/);
  for (const html of [es, en]) {
    assert.match(html, /name="id" value="campus-a"/);
    assert.match(html, /name="revision" value="3"/);
    assert.match(html, /name="name" maxlength="160" required value="Nombre &lt;ficticio&gt;"/);
    assert.match(html, /<option value="true" selected>/);
    assert.match(html, /action="\/auth\/organization\/campuses"/);
  }
});
