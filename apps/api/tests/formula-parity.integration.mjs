import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import {
  createSecurityStore,
  hash,
} from "@aulentis/database/security/store.mjs";
import { processFormulaJob } from "@aulentis/database/security/formula-calculations.mjs";
import {
  corpus,
  money,
} from "../../../tests/fixtures/formula-parity-corpus.mjs";
import { readReference } from "../../../scripts/formula-parity.mjs";

const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
test("AT-F08.06 / AT-X05 golden synthetic teacher pay through Studio, published graph, worker, recalc and immutable history", async () => {
  const pool = createPool(process.env.TEST_RUNTIME_URL),
    store = createSecurityStore(pool);
  let handler;
  const server = createApi({
    security: (...args) => handler(...args),
    logger: () => {},
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  handler = securityHandler(
    {
      issuer: "http://127.0.0.1:39032/realms/aulentis-test",
      origin,
      clientId: "aulentis-test",
      synthetic: true,
    },
    store,
  );
  const login = (tenant, subject) =>
    store.login(tenant, { subject, mfa: true, sid: randomUUID() });
  const call = (token, path, data) =>
    fetch(origin + path, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        cookie: "aul-session=" + token,
        origin,
        "content-type": "application/json",
        "x-context-binding": hash(token),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      redirect: "manual",
    });
  const ok = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text());
    return response.json();
  };
  try {
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      requester = await login(A, "requester-synthetic-a");
    const teachers = corpus.filter((f) => f.group === "teacher_pay"),
      ref = readReference();
    const fixture = teachers[0],
      entity = randomUUID(),
      entityPath = "/api/v1/studio/entities/" + entity,
      formulaPath = "/api/v1/formulas/entities/" + entity,
      jobPath = "/api/v1/formulas/jobs";
    const fields = fixture.fields.map((f) => ({
      field: {
        ...f,
        label: f.key,
        ...(f.type === "decimal" ? { precision: 15, scale: 6 } : {}),
      },
    }));
    await ok(
      await call(admin, entityPath + "/draft", {
        expectedRevision: 0,
        draft: {
          contractVersion: 1,
          entityId: entity,
          name: "Synthetic golden teacher pay",
          sections: [{ key: "general", label: "General", fields }],
        },
      }),
    );
    await ok(
      await call(admin, entityPath + "/publish", { expectedRevision: 1 }),
    );
    const raw = (f) => ({
      ...f.inputs,
      base_pay: money(0),
      gross: money(0),
      deduction: money(0),
      net: money(0),
      net_ratio: "0",
    });
    const save = async (id, rev, f) =>
      ok(
        await call(admin, entityPath + "/records/" + id + "/save", {
          expectedRevision: rev,
          values: raw(f),
        }),
      );
    // Evaluate the complete four-case corpus through persistent worker, not just the pure evaluator.
    const records = teachers.map((f) => ({ fixture: f, id: randomUUID() }));
    for (const row of records) await save(row.id, 0, row.fixture);
    const published = await ok(
      await call(admin, formulaPath + "/publish", {
        schemaRevision: 2,
        expectedGraphRevision: 0,
        definitions: fixture.outputs.map(({ key, source }) => ({
          key,
          source,
        })),
      }),
      201,
    );
    assert.equal(published.graph_revision, 1);
    const request = {
      entityId: entity,
      graphRevision: 1,
      recordIds: records.map((r) => r.id),
      idempotencyKey: randomUUID(),
    };
    const job = await ok(await call(admin, jobPath, request), 202);
    assert.equal(
      (await ok(await call(admin, jobPath, request), 202)).id,
      job.id,
    );
    assert.equal((await call(other, jobPath + "/" + job.id)).status, 404);
    assert.equal((await call(requester, jobPath + "/" + job.id)).status, 403);
    for (let i = 0; i < records.length; i++)
      assert.equal(await processFormulaJob(pool, A), true);
    assert.equal(await processFormulaJob(pool, A), false);
    const finished = await ok(await call(admin, jobPath + "/" + job.id));
    assert.equal(finished.processed, 4);
    assert.equal(finished.errors, 0);
    assert.equal(finished.state, "completed");
    const read = async (j, id) =>
      (await ok(await call(admin, jobPath + "/" + j.id + "/records/" + id)))
        .outcome;
    const expectGolden = (result, f) => {
      assert.equal(result.state, "calculated");
      const actual = Object.fromEntries(
        result.result.results.map((x) => [
          x.key,
          { kind: x.result.type.kind, value: x.result.value },
        ]),
      );
      assert.deepEqual(
        actual,
        Object.fromEntries(
          f.outputs.map((o) => [o.key, ref.results[f.id + "/" + o.key]]),
        ),
      );
      assert.deepEqual(
        actual,
        Object.fromEntries(f.outputs.map((o) => [o.key, o.expected])),
      );
    };
    for (const row of records)
      expectGolden(await read(job, row.id), row.fixture);
    const first = records[0],
      initial = await read(job, first.id),
      notApproved = teachers.find((f) => f.id === "teacher_not_approved");
    await save(first.id, 1, notApproved);
    const next = await ok(
      await call(admin, jobPath, {
        ...request,
        recordIds: [first.id],
        idempotencyKey: randomUUID(),
      }),
      202,
    );
    assert.equal(await processFormulaJob(pool, A), true);
    const recalculated = await read(next, first.id);
    expectGolden(recalculated, notApproved);
    assert.equal(recalculated.result.baseline.jobId, job.id);
    assert.deepEqual(recalculated.result.recalculated, ["net", "net_ratio"]);
    assert.ok(
      recalculated.result.usedOperations < initial.result.usedOperations,
    );
    assert.deepEqual(await read(job, first.id), initial);
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      await db.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      const row = (
        await db.query(
          "SELECT values_json FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND entity_id=$2 AND record_id=$3 ORDER BY revision DESC LIMIT 1",
          [A, entity, first.id],
        )
      ).rows[0].values_json;
      assert.deepEqual(row.net, money(0));
      assert.deepEqual(row.gross, money(0));
      assert.equal(row.approved, false);
    } finally {
      await db.query("ROLLBACK");
      db.release();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
