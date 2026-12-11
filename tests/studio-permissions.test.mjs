import assert from "node:assert/strict";
import test from "node:test";
import {
  allowsRecord,
  projectRow,
  projectSchema,
  requireStudioActor,
  visibleFields,
  writable,
} from "../packages/database/security/studio-permissions.mjs";
const snapshot = {
  sections: [
    {
      key: "main",
      label: "General",
      fields: [
        { field: { key: "public", type: "text" } },
        { field: { key: "secret", type: "text" } },
        { field: { key: "relation", type: "relation" } },
        {
          field: { key: "conditional", type: "text" },
          visibleWhen: {
            sourceKey: "secret",
            operator: "equals",
            value: "yes",
          },
        },
      ],
    },
  ],
};
const grant = {
  read_fields: ["public", "relation", "conditional"],
  write_fields: ["public"],
  record_ids: ["one"],
};
test("F06.05 delegated projection hides sensitive, relationship and conditional fields", () => {
  assert.deepEqual(visibleFields(grant, snapshot), ["public"]);
  assert.deepEqual(projectSchema(grant, snapshot).sections[0].fields, [
    snapshot.sections[0].fields[0],
  ]);
  assert.deepEqual(
    projectRow(
      grant,
      {
        actor_subject: "private-actor",
        values_json: {
          public: "visible",
          secret: "hidden",
          relation: "target",
        },
      },
      ["public"],
    ),
    { actor_subject: "", values_json: { public: "visible" } },
  );
  assert.deepEqual(writable(grant, snapshot), []);
  assert.deepEqual(
    writable(grant, {
      sections: [{ fields: snapshot.sections[0].fields.slice(0, 2) }],
    }),
    ["public"],
  );
});
test("F06.05 explicit record scoping and MFA fail closed", () => {
  assert.equal(allowsRecord(grant, "one"), true);
  assert.equal(allowsRecord(grant, "two"), false);
  assert.equal(allowsRecord({ ...grant, record_ids: [] }, "one"), false);
  assert.equal(allowsRecord({ ...grant, record_ids: null }, "two"), true);
  assert.throws(() => requireStudioActor({ role: "admin", mfa: false }), {
    status: 403,
  });
  assert.throws(() => requireStudioActor({ role: "unknown", mfa: true }), {
    status: 403,
  });
  assert.doesNotThrow(() =>
    requireStudioActor({ role: "requester", mfa: true }),
  );
});
