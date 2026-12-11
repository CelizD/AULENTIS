import test from "node:test";
import assert from "node:assert/strict";
import {
  validateMapping,
  mapRecord,
} from "../packages/domain/studio-migration.mjs";
const draft = {
  sections: [
    { fields: [{ field: { key: "renamed" } }, { field: { key: "number" } }] },
  ],
};
test("F06.06 mapping declarative, strict and immutable", () => {
  const mapping = { renamed: { from: "old" }, number: { literal: 7 } };
  const values = { old: "note", secret: "private" };
  validateMapping(draft, mapping);
  assert.deepEqual(mapRecord(mapping, values, ["old", "secret"]), {
    renamed: "note",
    number: 7,
  });
  assert.deepEqual(values, { old: "note", secret: "private" });
  assert.throws(() =>
    validateMapping(draft, { renamed: { from: "old", literal: 1 } }),
  );
  assert.throws(() => validateMapping(draft, { unknown: { literal: 1 } }));
  assert.throws(() => validateMapping(draft, { renamed: { eval: "1" } }));
  assert.throws(() =>
    mapRecord({ renamed: { from: "unknown" } }, values, ["old"]),
  );
  assert.deepEqual(mapRecord({ renamed: { from: "old" } }, {}, ["old"]), {});
});
