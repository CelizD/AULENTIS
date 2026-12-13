import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPublication,
  calculateRecord,
} from "../packages/database/security/formula-calculations.mjs";
import { compileFormulaGraph } from "@aulentis/domain/formula-graph";
import { StudioValidationError } from "@aulentis/domain/studio";
const scope = {
  institutionId: "00000000-0000-4000-8000-000000000001",
  entityId: "00000000-0000-4000-8000-000000000002",
  schemaRevision: 1,
  graphRevision: 1,
};
const fields = ["quantity", "units", "a", "b", "independent"].map((key) => ({
  key,
  type: "integer",
  required: true,
}));
const snapshot = {
  sections: [
    {
      fields: fields.map((f) => ({ field: { ...f, label: f.key, max: 1000 } })),
    },
  ],
};
const defs = [
  { key: "a", source: "$quantity * 2" },
  { key: "b", source: "IF($a > 0, $a + 3, 0)" },
  { key: "independent", source: "$units + 1" },
];
const graph = (revision, definitions, prev = [], max = new Map()) => {
  const s = { ...scope, graphRevision: revision };
  return compileFormulaGraph(
    s,
    fields,
    buildPublication(s, fields, definitions, prev, max),
  );
};
const stripped = (g) => g.formulas.map(({ compiled, ...d }) => d);
const maxOf = (g) => new Map(g.formulas.map((f) => [f.key, f.revision]));
test("AT-F08.05 server-derived revisions change dependents and pin exact versions", () => {
  const first = graph(1, defs);
  const next = graph(
    2,
    defs.map((d) => (d.key === "a" ? { ...d, source: "$quantity * 3" } : d)),
    stripped(first),
    maxOf(first),
  );
  assert.deepEqual(
    next.formulas.map((f) => [f.key, f.revision]),
    [
      ["a", 2],
      ["b", 2],
      ["independent", 1],
    ],
  );
  assert.deepEqual(
    next.formulas.find((f) => f.key === "b").dependencyVersions,
    [{ key: "a", revision: 2 }],
  );
  const removed = graph(
    3,
    defs.filter((d) => d.key !== "independent"),
    stripped(next),
    maxOf(next),
  );
  const restored = graph(4, defs, stripped(removed), maxOf(next));
  assert.equal(
    restored.formulas.find((f) => f.key === "independent").revision,
    2,
  );
});
test("AT-F08.05 selective results equal full evaluation including canonical trace paths", () => {
  const g = graph(1, defs),
    raw = { quantity: 2, units: 3, a: 0, b: 0, independent: 0 };
  const initial = calculateRecord(g, snapshot, raw);
  const baseline = {
    graph: g,
    raw,
    result: initial,
    provenance: { jobId: "synthetic", graphRevision: 1, recordRevision: 1 },
  };
  for (let quantity = 0; quantity < 10; quantity++) {
    const input = { ...raw, quantity };
    const full = calculateRecord(g, snapshot, input);
    const selective = calculateRecord(g, snapshot, input, baseline);
    assert.deepEqual(selective.results, full.results);
    assert.ok(!selective.recalculated.includes("independent"));
    assert.ok(selective.usedOperations < full.usedOperations);
  }
  const newGraph = graph(
    2,
    defs.map((d) => (d.key === "b" ? { ...d, source: "$a + 7" } : d)),
    stripped(g),
    maxOf(g),
  );
  const partial = calculateRecord(newGraph, snapshot, raw, baseline);
  assert.deepEqual(partial.recalculated, ["b"]);
  assert.deepEqual(
    partial.results,
    calculateRecord(newGraph, snapshot, raw).results,
  );
});
test("AT-F08.05 rejects destination overflow and invalid cache metadata", () => {
  const g = graph(1, defs),
    raw = { quantity: 700, units: 3, a: 0, b: 0, independent: 0 };
  assert.throws(() => calculateRecord(g, snapshot, raw), StudioValidationError);
  const input = { ...raw, quantity: 2 },
    result = calculateRecord(g, snapshot, input);
  const baseline = {
    graph: g,
    raw: input,
    result: { ...result, policyVersion: 2 },
    provenance: {},
  };
  assert.throws(
    () => calculateRecord(g, snapshot, input, baseline),
    /Invalid trusted calculation baseline/,
  );
});
