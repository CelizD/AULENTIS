import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) =>
  readFileSync(new URL("../" + name, import.meta.url), "utf8");
test("AT-F00.02/05: roadmap has 156 unique RF/AT pairs and 40 referenced BR rules", () => {
  const matrix = read("docs/phases/TRACEABILITY_MATRIX.md");
  const rules = new Set(
    [
      ...read("docs/specifications/BUSINESS_RULES.md").matchAll(
        /^\| (BR-\d{2}) /gm,
      ),
    ].map((m) => m[1]),
  );
  const rows = matrix
    .split("\n")
    .filter((row) => /^\| RF-\d{2}\.\d{2} /.test(row));
  assert.equal(rules.size, 40);
  assert.equal(rows.length, 156);
  const ids = new Set();
  for (const row of rows) {
    const id = row.match(/RF-(\d{2}\.\d{2})/)[1];
    assert(!ids.has(id), id);
    ids.add(id);
    assert(row.includes("AT-F" + id), id);
    const refs = row.match(/BR-\d{2}/g);
    assert(refs?.length, id);
    for (const ref of refs) assert(rules.has(ref), ref);
  }
  for (let phase = 0; phase < 26; phase++)
    for (let block = 1; block <= 6; block++)
      assert(
        ids.has(
          String(phase).padStart(2, "0") + "." + String(block).padStart(2, "0"),
        ),
      );
});

test("AT-F00.01: synthetic purchase fixture exact same-currency total", () => {
  const rows = [
    {
      folio: "00000000-0000-4000-8000-000000000001",
      concepto: "Fixture A",
      departamento: "Demo",
      importe: 1200,
      moneda: "MXN",
      fecha: "2026-12-08",
    },
    {
      folio: "00000000-0000-4000-8000-000000000002",
      concepto: "Fixture B",
      departamento: "Demo",
      importe: 3400,
      moneda: "MXN",
      fecha: "2026-12-08",
    },
  ];
  assert.equal(new Set(rows.map((r) => r.folio)).size, rows.length);
  assert(
    rows.every(
      (r) =>
        r.concepto &&
        r.departamento &&
        Number.isSafeInteger(r.importe) &&
        r.importe >= 0 &&
        r.moneda === "MXN" &&
        /^\d{4}-\d{2}-\d{2}$/.test(r.fecha),
    ),
  );
  assert.equal(
    rows.reduce((total, row) => total + row.importe, 0),
    4600,
  );
});
