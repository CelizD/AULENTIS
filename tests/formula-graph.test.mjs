import assert from "node:assert/strict";
import test from "node:test";
import {
  GRAPH_VERSION,
  GRAPH_LIMITS,
  FormulaGraphError,
  compileFormulaGraph,
  planRecalculation,
  planGraphTransition,
} from "@aulentis/domain/formula-graph";
import { validateStudioSchema } from "@aulentis/domain/studio";

const scope = {
  institutionId: "00000000-0000-4000-8000-000000000001",
  entityId: "00000000-0000-4000-8000-000000000002",
  schemaRevision: 1,
  graphRevision: 1,
};
const field = (key, type = "integer", required = true, currency = "MXN") => ({
  key,
  type,
  required,
  ...(type === "money" ? { currency } : {}),
});
const pin = (key, revision = 1) => ({ key, revision });
const def = (
  key,
  source,
  dependencyVersions = [],
  revision = 1,
  schemaRevision = 1,
) => ({
  key,
  revision,
  schemaRevision,
  languageVersion: 1,
  precisionVersion: 1,
  source,
  dependencyVersions,
});
const fixtureFields = [
  field("hours", "decimal"),
  field("rate", "money"),
  field("bonus", "money"),
  field("gross", "money"),
  field("net", "money"),
  field("summary", "money"),
  field("units"),
  field("independent"),
  field("memo", "text"),
];
const fixtureDefs = [
  def("summary", "$net + $bonus", [pin("net")]),
  def("independent", "$units * 2"),
  def("net", "$gross + $bonus", [pin("gross")]),
  def("gross", "ROUND($hours * $rate, 2)"),
];
const build = (defs = fixtureDefs, fields = fixtureFields, s = scope) =>
  compileFormulaGraph(s, fields, defs);
const plan = (g, inputs = [], formulas = [], s = g.scope) =>
  planRecalculation(g, s, { inputs, formulas });
function rejects(fn, code, { causeCode = null, cycle = null } = {}) {
  assert.throws(
    fn,
    (e) =>
      e instanceof FormulaGraphError &&
      e.code === code &&
      typeof e.path === "string" &&
      e.causeCode === causeCode &&
      (!cycle || JSON.stringify(e.cycle) === JSON.stringify(cycle)),
  );
}
function find(g, k) {
  return g.formulas.find((f) => f.key === k);
}

test("AT-F08.03: typed dependency graph from real Studio projection, deterministic topological order and edge pins", () => {
  const schema = validateStudioSchema(
    {
      contractVersion: 1,
      entityId: scope.entityId,
      fields: fixtureFields.map((f) => ({
        ...f,
        label: f.key,
        ...(f.type === "decimal" ? { precision: 10, scale: 2 } : {}),
        ...(f.type === "text" ? { maxLength: 100 } : {}),
      })),
    },
    { tenantId: scope.institutionId },
  );
  const projected = schema.fields.map((f) =>
    field(f.key, f.type, f.required, f.currency),
  );
  const g = build(fixtureDefs, projected);
  assert.equal(g.version, GRAPH_VERSION);
  assert.deepEqual(g.order, ["gross", "independent", "net", "summary"]);
  assert.deepEqual(
    g.formulas.map((f) => f.key),
    ["gross", "independent", "net", "summary"],
  );
  assert.deepEqual(find(g, "gross").compiled.resultType, {
    kind: "money",
    nullable: false,
    currency: "MXN",
  });
  assert.deepEqual(find(g, "gross").compiled.references, ["hours", "rate"]);
  assert.deepEqual(g.edges, [
    { from: "bonus", to: "net", kind: "input" },
    { from: "bonus", to: "summary", kind: "input" },
    { from: "gross", to: "net", kind: "formula", revision: 1 },
    { from: "hours", to: "gross", kind: "input" },
    { from: "net", to: "summary", kind: "formula", revision: 1 },
    { from: "rate", to: "gross", kind: "input" },
    { from: "units", to: "independent", kind: "input" },
  ]);
  assert.deepEqual(
    build([...fixtureDefs].reverse(), [...projected].reverse()),
    g,
  );
  assert(
    Object.isFrozen(g) &&
      Object.isFrozen(g.scope) &&
      Object.isFrozen(g.edges[0]),
  );
  assert(
    Object.isFrozen(find(g, "gross").compiled.ast) &&
      Object.isFrozen(g.formulas[0].dependencyVersions),
  );
  assert(Object.isFrozen(g.fields[0]) && Object.isFrozen(g.order));
  // Caller objects are not retained/mutated; a copied JSON graph is not a verified graph.
  const mutable = structuredClone(fixtureDefs);
  const h = build(mutable);
  mutable[0].source = "1";
  mutable[0].dependencyVersions[0].revision = 77;
  assert.equal(find(h, "summary").source, "$net + $bonus");
  rejects(
    () => plan(JSON.parse(JSON.stringify(g)), ["hours"]),
    "UNVERIFIED_GRAPH",
  );
  const raw = g.formulas.map(({ compiled, ...definition }) => definition);
  assert.deepEqual(build(raw, g.fields, g.scope), g);
});

test("AT-F08.03: selective invalidation finds transitive dependents only; diamond, merged roots and no-op", () => {
  const g = build();
  assert.deepEqual(plan(g, ["hours"]).work, [
    pin("gross"),
    pin("net"),
    pin("summary"),
  ]);
  assert.deepEqual(plan(g, ["bonus"]).order, ["net", "summary"]);
  assert.deepEqual(plan(g, ["units"]).work, [pin("independent")]);
  assert.deepEqual(plan(g, ["memo"]).order, []);
  assert.deepEqual(plan(g, [], ["net"]).order, ["net", "summary"]);
  assert.deepEqual(plan(g, ["rate", "hours", "units"], ["net"]).order, [
    "gross",
    "independent",
    "net",
    "summary",
  ]);
  assert.deepEqual(plan(g).work, []);
  const diamond = build(
    [
      def("left", "$root + $seed", [pin("root")]),
      def("right", "$root * 2", [pin("root")]),
      def("join", "$left + $right + $left", [pin("left"), pin("right")]),
      def("root", "$seed * 2"),
    ],
    ["seed", "root", "left", "right", "join", "unrelated"].map((k) => field(k)),
  );
  assert.deepEqual(diamond.order, ["root", "left", "right", "join"]);
  assert.deepEqual(plan(diamond, ["seed"], ["left"]).order, [
    "root",
    "left",
    "right",
    "join",
  ]);
  assert.deepEqual(plan(diamond, ["unrelated"]).work, []);
  assert.equal(
    diamond.edges.filter((e) => e.from === "left" && e.to === "join").length,
    1,
  );
  const scheduled = plan(g, ["units", "hours"]);
  assert(
    Object.isFrozen(scheduled) &&
      Object.isFrozen(scheduled.work[0]) &&
      Object.isFrozen(scheduled.order),
  );
  const empty = build([], []);
  assert.deepEqual(empty.order, []);
  assert.deepEqual(plan(empty).work, []);
});

test("AT-F08.03: direct and indirect cycles fail closed, including unchosen IF branches", () => {
  const fields = ["a", "b", "c", "after", "input"].map((k) => field(k));
  rejects(
    () => build([def("a", "$a + 1", [pin("a")])], fields),
    "CYCLE_DETECTED",
    { cycle: ["a", "a"] },
  );
  const cyclic = [
    def("c", "$a + 1", [pin("a")]),
    def("after", "$b + 1", [pin("b")]),
    def("b", "$c + 1", [pin("c")]),
    def("a", "IF(false, $b, 0)", [pin("b")]),
  ];
  rejects(() => build(cyclic, fields), "CYCLE_DETECTED", {
    cycle: ["a", "b", "c", "a"],
  });
  rejects(
    () => build([...cyclic].reverse(), [...fields].reverse()),
    "CYCLE_DETECTED",
    { cycle: ["a", "b", "c", "a"] },
  );
  // Acyclic IF must conservatively list references from *both* branches.
  const g = build(
    [def("a", "1"), def("b", "IF(true, $input, $a)", [pin("a")])],
    fields,
  );
  assert.deepEqual(find(g, "b").compiled.references, ["a", "input"]);
  assert.deepEqual(plan(g, [], ["a"]).order, ["a", "b"]);
});

test("AT-F08.03: F08.01 validator rejects missing/foreign fields, function injection and target type/currency/nullability", () => {
  rejects(
    () => build([def("gross", "$private_salary * $rate")]),
    "FORMULA_VALIDATION",
    { causeCode: "UNKNOWN_REFERENCE" },
  );
  rejects(() => build([def("gross", "fetch($rate)")]), "FORMULA_VALIDATION", {
    causeCode: "UNKNOWN_IDENTIFIER",
  });
  rejects(
    () => build([def("gross", "$rate.amountMinor")]),
    "FORMULA_VALIDATION",
    { causeCode: "INVALID_TOKEN" },
  );
  rejects(() => build([def("absent", "1")]), "UNKNOWN_TARGET");
  rejects(() => build([def("gross", "1")]), "TARGET_TYPE_MISMATCH");
  rejects(() => build([def("gross", "null")]), "NULLABLE_TARGET");
  rejects(
    () =>
      build(
        [def("gross", "$rate")],
        [field("gross", "money"), field("rate", "money", true, "USD")],
      ),
    "TARGET_CURRENCY_MISMATCH",
  );
  rejects(
    () =>
      build(
        [def("gross", "$rate")],
        [field("gross", "money"), field("rate", "money", false)],
      ),
    "NULLABLE_TARGET",
  );
  rejects(
    () => build([def("doc", "null")], [field("doc", "attachment", false)]),
    "UNSUPPORTED_TARGET",
  );
  rejects(
    () =>
      build(
        [def("memo", "$doc")],
        [field("memo", "text"), field("doc", "attachment")],
      ),
    "FORMULA_VALIDATION",
    { causeCode: "UNSUPPORTED_REFERENCE_TYPE" },
  );
  rejects(
    () => build([def("a", "$d")], [field("a"), field("d", "decimal")]),
    "TARGET_TYPE_MISMATCH",
  );
  const widened = build(
    [def("d", "1"), def("t", "$choice"), def("nullable", "null")],
    [
      field("d", "decimal"),
      field("choice", "enum"),
      field("t", "text"),
      field("nullable", "money", false),
    ],
  );
  assert.deepEqual(find(widened, "d").compiled.resultType, {
    kind: "integer",
    nullable: false,
  });
  assert.deepEqual(find(widened, "nullable").compiled.resultType, {
    kind: "null",
    nullable: true,
  });
  assert.deepEqual(find(widened, "t").compiled.resultType, {
    kind: "enum",
    nullable: false,
  });
  // Security diagnostics do not include source text, input values or field keys.
  assert.throws(
    () => build([def("gross", "$private_salary")]),
    (e) =>
      e instanceof FormulaGraphError && !e.message.includes("private_salary"),
  );
});

test("AT-F08.03: formula/schema/contract revisions and exact computed dependency pins", () => {
  const valid = [
    def("gross", "$hours * $rate", [], 5),
    def("net", "$gross + $bonus", [pin("gross", 5)], 2),
  ];
  const g = build(valid);
  assert.deepEqual(plan(g, ["rate"]).work, [pin("gross", 5), pin("net", 2)]);
  assert.deepEqual(
    g.edges.find((e) => e.from === "gross"),
    { from: "gross", to: "net", kind: "formula", revision: 5 },
  );
  rejects(
    () => build([valid[0], def("net", "$gross + $bonus")]),
    "MISSING_DEPENDENCY_PIN",
  );
  rejects(
    () => build([valid[0], def("net", "$gross + $bonus", [pin("gross", 4)])]),
    "DEPENDENCY_REVISION_MISMATCH",
  );
  rejects(
    () =>
      build([
        valid[0],
        def("net", "$gross + $bonus", [pin("gross", 5), pin("bonus")]),
      ]),
    "UNEXPECTED_DEPENDENCY_PIN",
  );
  rejects(
    () =>
      build([
        valid[0],
        def("net", "$gross + $bonus", [pin("gross", 5), pin("gross", 5)]),
      ]),
    "DUPLICATE_DEPENDENCY_PIN",
  );
  rejects(
    () => build([def("gross", "$hours * $rate", [pin("gross")])]),
    "UNEXPECTED_DEPENDENCY_PIN",
  );
  rejects(
    () => build([def("gross", "$hours * $rate", [pin("private")])]),
    "UNEXPECTED_DEPENDENCY_PIN",
  );
  rejects(
    () => build([def("gross", "$hours * $rate", [], 1, 2)]),
    "SCHEMA_REVISION_MISMATCH",
  );
  rejects(
    () => build([{ ...valid[0], languageVersion: 2 }]),
    "UNSUPPORTED_CONTRACT_VERSION",
  );
  rejects(
    () => build([{ ...valid[0], precisionVersion: 2 }]),
    "UNSUPPORTED_CONTRACT_VERSION",
  );
  rejects(() => build([{ ...valid[0], revision: 0 }]), "INVALID_REVISION");
  rejects(
    () => build([{ ...valid[0], revision: 2147483648 }]),
    "INVALID_REVISION",
  );
  rejects(
    () => build([valid[0], { ...valid[0], revision: 6 }]),
    "DUPLICATE_TARGET",
  );
});

test("AT-F08.03: scope checks, stale snapshots and change-set classification", () => {
  const g = build();
  rejects(
    () => plan(g, ["hours"], [], { ...scope, graphRevision: 2 }),
    "SCOPE_MISMATCH",
  );
  rejects(
    () => plan(g, ["hours"], [], { ...scope, schemaRevision: 2 }),
    "SCOPE_MISMATCH",
  );
  rejects(
    () =>
      plan(g, ["hours"], [], {
        ...scope,
        institutionId: "00000000-0000-4000-8000-000000000003",
      }),
    "SCOPE_MISMATCH",
  );
  rejects(
    () =>
      plan(g, ["hours"], [], {
        ...scope,
        entityId: "00000000-0000-4000-8000-000000000003",
      }),
    "SCOPE_MISMATCH",
  );
  rejects(() => plan(g, ["private"]), "INVALID_CHANGE_KEY");
  rejects(() => plan(g, ["net"]), "INVALID_CHANGE_KEY");
  rejects(() => plan(g, [], ["hours"]), "INVALID_CHANGE_KEY");
  rejects(() => plan(g, ["hours", "hours"]), "DUPLICATE_CHANGE_KEY");
  rejects(() => plan(g, [], ["net", "net"]), "DUPLICATE_CHANGE_KEY");
  rejects(
    () =>
      planRecalculation(g, scope, { inputs: [], formulas: [], bypass: true }),
    "INVALID_OBJECT",
  );
  rejects(
    () => build([], [], { ...scope, institutionId: "tenant" }),
    "INVALID_SCOPE",
  );
  rejects(
    () => build([], [], { ...scope, graphRevision: 0 }),
    "INVALID_REVISION",
  );
  rejects(
    () =>
      planGraphTransition(
        g,
        build(fixtureDefs, fixtureFields, {
          ...scope,
          entityId: "00000000-0000-4000-8000-000000000005",
        }),
      ),
    "SCOPE_MISMATCH",
  );
  rejects(
    () =>
      planGraphTransition(
        build(fixtureDefs, fixtureFields, { ...scope, graphRevision: 2 }),
        g,
      ),
    "STALE_GRAPH",
  );
});

test("AT-F08.03: snapshot transition advances pins, invalidates changed subgraph only, detects immutable version drift", () => {
  const old = build();
  const rev2 = { ...scope, graphRevision: 2 };
  const nextDefs = [
    def("gross", "ROUND($hours * $rate, 1)", [], 2),
    def("net", "$gross + $bonus", [pin("gross", 2)], 2),
    def("summary", "$net + $bonus", [pin("net", 2)], 2),
    fixtureDefs[1],
  ];
  const next = build(nextDefs, fixtureFields, rev2);
  assert.deepEqual(planGraphTransition(old, next).work, [
    pin("gross", 2),
    pin("net", 2),
    pin("summary", 2),
  ]);
  assert.deepEqual(planGraphTransition(old, next).changedFormulas, [
    "gross",
    "net",
    "summary",
  ]);
  assert.deepEqual(
    planGraphTransition(old, build([...fixtureDefs].reverse())).work,
    [],
  );
  assert.deepEqual(
    planGraphTransition(old, build(fixtureDefs, fixtureFields, rev2)).work,
    [],
  );
  rejects(
    () => planGraphTransition(old, build(nextDefs)),
    "GRAPH_REVISION_CONFLICT",
  );
  rejects(
    () =>
      planGraphTransition(
        old,
        build(
          [def("gross", "$hours * $rate"), ...fixtureDefs.slice(0, 3)],
          fixtureFields,
          rev2,
        ),
      ),
    "FORMULA_REVISION_CONFLICT",
  );
  // An unchanged revision may not change only the dependency pins either.
  rejects(
    () =>
      planGraphTransition(
        old,
        build(
          [
            nextDefs[0],
            { ...nextDefs[1], revision: 1 },
            { ...nextDefs[2], dependencyVersions: [pin("net", 1)] },
            fixtureDefs[1],
          ],
          fixtureFields,
          rev2,
        ),
      ),
    "FORMULA_REVISION_CONFLICT",
  );
  rejects(
    () =>
      planGraphTransition(
        next,
        build(fixtureDefs, fixtureFields, { ...scope, graphRevision: 3 }),
      ),
    "STALE_FORMULA_REVISION",
  );
  rejects(
    () =>
      planGraphTransition(
        old,
        build(fixtureDefs, [...fixtureFields, field("new_input")], rev2),
      ),
    "SCHEMA_DRIFT",
  );
});

test("AT-F08.03: adding/removing formula and schema upgrade invalidates exactly or fully as appropriate", () => {
  const old = build();
  // gross returns to an input: net's pin is removed and its revision advances.
  const removedDefs = [
    def("net", "$gross + $bonus", [], 2),
    def("summary", "$net + $bonus", [pin("net", 2)], 2),
    fixtureDefs[1],
  ];
  const next = build(removedDefs, fixtureFields, {
    ...scope,
    graphRevision: 2,
  });
  const removal = planGraphTransition(old, next);
  assert.deepEqual(removal.removed, ["gross"]);
  assert.deepEqual(removal.changedInputs, ["gross"]);
  assert.deepEqual(removal.work, [pin("net", 2), pin("summary", 2)]);
  assert.equal(removal.full, false);
  // Add a formerly raw field as a formula; previous dependents repin.
  const addition = build(
    [
      def("gross", "$hours * $rate", [], 3),
      def("net", "$gross + $bonus", [pin("gross", 3)], 3),
      def("summary", "$net + $bonus", [pin("net", 3)], 3),
      fixtureDefs[1],
    ],
    fixtureFields,
    { ...scope, graphRevision: 3 },
  );
  assert.deepEqual(planGraphTransition(next, addition).work, [
    pin("gross", 3),
    pin("net", 3),
    pin("summary", 3),
  ]);
  const schema2 = { ...scope, schemaRevision: 2, graphRevision: 2 };
  const defs2 = fixtureDefs.map((d) => ({
    ...d,
    schemaRevision: 2,
    revision: 2,
    dependencyVersions: d.dependencyVersions.map((p) => ({
      ...p,
      revision: 2,
    })),
  }));
  const upgraded = build(defs2, fixtureFields, schema2);
  const all = planGraphTransition(old, upgraded);
  assert.equal(all.full, true);
  assert.deepEqual(all.order, upgraded.order);
  assert.deepEqual(
    all.work,
    upgraded.order.map((k) => pin(k, 2)),
  );
  rejects(
    () =>
      planGraphTransition(
        upgraded,
        build(fixtureDefs, fixtureFields, { ...scope, graphRevision: 3 }),
      ),
    "STALE_GRAPH",
  );
  rejects(
    () =>
      planGraphTransition(
        old,
        build(
          fixtureDefs.map((d) => ({ ...d, schemaRevision: 2 })),
          fixtureFields,
          schema2,
        ),
      ),
    "FORMULA_REVISION_CONFLICT",
  );
  const noFormulas = build([], fixtureFields, { ...scope, graphRevision: 2 });
  assert.deepEqual(planGraphTransition(old, noFormulas).removed, [
    "gross",
    "independent",
    "net",
    "summary",
  ]);
  assert.deepEqual(planGraphTransition(old, noFormulas).order, []);
});

test("AT-F08.03: graph quotas, empty/forged metadata, JSON object validation and malicious arrays", () => {
  const inputs = Array.from({ length: 20 }, (_, i) => "x" + i);
  const outputs = Array.from({ length: 20 }, (_, i) => "f" + i);
  const fields = [...inputs, ...outputs].map((k) => field(k));
  const source = inputs.map((k) => "$" + k).join(" + ");
  const defs = outputs.map((k) => def(k, source));
  assert.equal(build(defs, fields).edges.length, GRAPH_LIMITS.edges);
  rejects(
    () =>
      build(
        [
          ...defs.slice(0, -1),
          def(outputs.at(-1), source + " + $f0", [pin("f0")]),
        ],
        fields,
      ),
    "GRAPH_EDGE_LIMIT",
  );
  const padding = " ".repeat(4095) + "1";
  const big = outputs.slice(0, 16).map((k) => def(k, padding));
  assert.equal(build(big, fields).formulas.length, 16);
  rejects(
    () => build([...big, def(outputs[16], padding)], fields),
    "GRAPH_SOURCE_LIMIT",
  );
  rejects(
    () => build([def("f0", " ".repeat(4096) + "1")], fields),
    "FORMULA_VALIDATION",
    { causeCode: "SOURCE_LIMIT" },
  );
  rejects(
    () =>
      build(
        [],
        Array.from({ length: 41 }, (_, i) => field("a" + i)),
      ),
    "INVALID_LIST",
  );
  rejects(
    () =>
      build(
        Array.from({ length: 41 }, () => def("f0", "1")),
        fields,
      ),
    "INVALID_LIST",
  );
  rejects(() => build([], [field("a"), field("a")]), "FORMULA_VALIDATION", {
    causeCode: "DUPLICATE_FIELD",
  });
  rejects(() => build([], [field("constructor")]), "FORMULA_VALIDATION", {
    causeCode: "INVALID_FIELD",
  });
  rejects(
    () => build([{ ...fixtureDefs[0], compiled: { references: [] } }]),
    "INVALID_OBJECT",
  );
  rejects(
    () => build([def("gross", "$hours * $rate", new Array(1))]),
    "INVALID_LIST",
  );
  let invoked = false;
  const getter = {
    ...fixtureDefs[0],
    get source() {
      invoked = true;
      return "1";
    },
  };
  rejects(() => build([getter]), "INVALID_OBJECT");
  const badScope = {
    ...scope,
    get graphRevision() {
      invoked = true;
      return 1;
    },
  };
  rejects(() => build([], [], badScope), "INVALID_SCOPE");
  const badFields = [
    {
      key: "x",
      required: true,
      get type() {
        invoked = true;
        return "integer";
      },
    },
  ];
  rejects(() => build([], badFields), "FORMULA_VALIDATION", {
    causeCode: "INVALID_PROPERTIES",
  });
  const badArray = [fixtureDefs[0]];
  Object.setPrototypeOf(badArray, {
    entries() {
      invoked = true;
    },
  });
  rejects(() => build(badArray), "INVALID_LIST");
  assert.equal(invoked, false);
});

test("AT-F08.03: generated DAG order and selective recalculation match independent reachability oracle", () => {
  // Synthetic forward-only DAG: choose deterministic edges, compare with a naive
  // fixed-point algorithm independent of the compiler's Kahn/queue planner.
  const raw = ["r0", "r1", "r2"];
  const computed = Array.from(
    { length: 14 },
    (_, i) => "f" + String(i).padStart(2, "0"),
  );
  const expressions = computed.map((k, i) => {
    const candidates = [...raw, ...computed.slice(0, i)];
    let refs = candidates.filter((_, j) => (i * 19 + j * 7 + 3) % 5 === 0);
    if (!refs.length) refs = [raw[i % 3]];
    return { k, refs };
  });
  const defs = expressions.map(({ k, refs }) =>
    def(
      k,
      refs.map((r) => "$" + r).join(" + "),
      refs.filter((r) => computed.includes(r)).map((r) => pin(r)),
    ),
  );
  const g = build(
    [...defs].reverse(),
    [...raw, ...computed].map((k) => field(k)),
  );
  const idx = new Map(g.order.map((k, i) => [k, i]));
  for (const { k, refs } of expressions)
    for (const r of refs) if (idx.has(r)) assert(idx.get(r) < idx.get(k));
  for (const root of [...raw, ...computed]) {
    const expected = new Set([root]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const { k, refs } of expressions)
        if (!expected.has(k) && refs.some((r) => expected.has(r))) {
          expected.add(k);
          changed = true;
        }
    }
    const got = plan(
      g,
      raw.includes(root) ? [root] : [],
      computed.includes(root) ? [root] : [],
    );
    assert.deepEqual(
      got.order,
      g.order.filter((k) => expected.has(k)),
    );
  }
});
