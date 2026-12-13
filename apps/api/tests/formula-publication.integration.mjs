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
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
test("AT-F08.05 publication, pinned revisions, resumable jobs, verified selective reuse, historical differences, MFA and RLS", async () => {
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
  const login = (tenant, subject, mfa = true) =>
    store.login(tenant, { subject, mfa, sid: randomUUID() });
  const call = (token, path, data, extra = {}) =>
    fetch(origin + path, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        cookie: "aul-session=" + token,
        origin,
        "content-type": "application/json",
        "x-context-binding": hash(token),
        ...extra,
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
      requester = await login(A, "requester-synthetic-a"),
      weak = await login(A, "admin-synthetic-a", false);
    const entity = randomUUID(),
      one = randomUUID(),
      two = randomUUID();
    const entityPath = "/api/v1/studio/entities/" + entity,
      formulaPath = "/api/v1/formulas/entities/" + entity,
      jobPath = "/api/v1/formulas/jobs";
    const fields = [
      { key: "hours", type: "integer" },
      { key: "rate", type: "money", currency: "MXN" },
      { key: "gross", type: "money", currency: "MXN" },
      { key: "net", type: "money", currency: "MXN" },
      { key: "units", type: "integer" },
      { key: "independent", type: "integer" },
    ].map((f) => ({ field: { ...f, label: f.key, required: true } }));
    await ok(
      await call(admin, entityPath + "/draft", {
        expectedRevision: 0,
        draft: {
          contractVersion: 1,
          entityId: entity,
          name: "Formula synthetic",
          sections: [{ key: "general", label: "General", fields }],
        },
      }),
    );
    await ok(
      await call(admin, entityPath + "/publish", { expectedRevision: 1 }),
    );
    const money = (amountMinor) => ({ amountMinor, currency: "MXN" });
    const raw = (hours, units = 4) => ({
      hours,
      rate: money(1001),
      gross: money(0),
      net: money(0),
      units,
      independent: 0,
    });
    const save = (id, rev, vals) =>
      call(admin, entityPath + "/records/" + id + "/save", {
        expectedRevision: rev,
        values: vals,
      });
    await ok(await save(one, 0, raw(2)));
    await ok(await save(two, 0, raw(3)));
    const defs = [
      { key: "gross", source: "$hours * $rate" },
      { key: "net", source: "$gross + $rate" },
      { key: "independent", source: "$units * 2" },
    ];
    const publish = (
      expectedGraphRevision,
      definitions = defs,
      token = admin,
    ) =>
      call(token, formulaPath + "/publish", {
        expectedGraphRevision,
        schemaRevision: 2,
        definitions,
      });
    assert.equal((await publish(0, defs, requester)).status, 403);
    assert.equal((await publish(0, defs, weak)).status, 403);
    assert.equal((await call(other, formulaPath)).status, 404);
    assert.equal(
      (await publish(0, [{ key: "gross", source: "$gross" }])).status,
      400,
    );
    const p1 = await ok(await publish(0), 201);
    assert.equal(p1.graph_revision, 1);
    assert.equal((await publish(0)).status, 409);
    assert.equal((await publish(1)).status, 409);
    const request = {
      entityId: entity,
      graphRevision: 1,
      recordIds: [two, one],
      idempotencyKey: randomUUID(),
    };
    assert.equal(
      (await call(admin, jobPath, request, { "x-context-binding": "bad" }))
        .status,
      409,
    );
    const j1 = await ok(await call(admin, jobPath, request), 202);
    assert.equal(
      (
        await ok(
          await call(admin, jobPath, { ...request, recordIds: [one, two] }),
          202,
        )
      ).id,
      j1.id,
    );
    assert.equal(
      (await call(admin, jobPath, { ...request, recordIds: [one] })).status,
      409,
    );
    assert.equal((await call(other, jobPath + "/" + j1.id)).status, 404);
    assert.equal((await call(requester, jobPath + "/" + j1.id)).status, 403);
    assert.equal(await processFormulaJob(pool, B), false);
    assert.equal(await processFormulaJob(pool, A), true);
    const partial = await ok(await call(admin, jobPath + "/" + j1.id));
    assert.equal(partial.processed, 1);
    assert.equal(partial.state, "queued");
    // A newly created worker pool resumes committed progress rather than duplicating it.
    const resumed = createPool(process.env.TEST_RUNTIME_URL);
    try {
      const workers = await Promise.all([
        processFormulaJob(resumed, A),
        processFormulaJob(pool, A),
      ]);
      assert.deepEqual(workers.sort(), [false, true]);
    } finally {
      await resumed.end();
    }
    assert.equal(await processFormulaJob(pool, A), false);
    const finished = await ok(await call(admin, jobPath + "/" + j1.id));
    assert.equal(finished.processed, 2);
    assert.equal(finished.state, "completed");
    assert.equal(finished.errors, 0);
    const read = async (job, record) =>
      (
        await ok(
          await call(admin, jobPath + "/" + job.id + "/records/" + record),
        )
      ).outcome;
    const first = await read(j1, one);
    const value = (out, key) =>
      out.result.results.find((x) => x.key === key).result.value;
    assert.deepEqual(value(first, "gross"), money(2002));
    assert.deepEqual(value(first, "net"), money(3003));
    assert.equal(value(first, "independent"), 8);
    assert.equal(first.result.baseline, null);
    await ok(await save(one, 1, raw(5)));
    const enqueue = async (graphRevision, recordIds) =>
      ok(
        await call(admin, jobPath, {
          entityId: entity,
          graphRevision,
          recordIds,
          idempotencyKey: randomUUID(),
        }),
        202,
      );
    const j2 = await enqueue(1, [one]);
    assert.equal(await processFormulaJob(pool, A), true);
    const second = await read(j2, one);
    assert.deepEqual(second.result.recalculated, ["gross", "net"]);
    assert.equal(second.result.baseline.jobId, j1.id);
    assert.deepEqual(value(second, "gross"), money(5005));
    assert.equal(value(second, "independent"), 8);
    assert.ok(second.result.usedOperations < first.result.usedOperations);
    assert.deepEqual(await read(j1, one), first);
    const defs2 = defs.map((d) =>
      d.key === "net" ? { ...d, source: "$gross + $rate * 2" } : d,
    );
    const p2 = await ok(await publish(1, defs2), 201);
    assert.equal(p2.definitions.find((d) => d.key === "gross").revision, 1);
    assert.equal(p2.definitions.find((d) => d.key === "net").revision, 2);
    const j3 = await enqueue(2, [one]);
    assert.equal(await processFormulaJob(pool, A), true);
    const third = await read(j3, one);
    assert.deepEqual(third.result.recalculated, ["net"]);
    assert.deepEqual(value(third, "net"), money(7007));
    assert.equal(
      third.result.differences.find((d) => d.key === "net").kind,
      "changed",
    );
    const j4 = await enqueue(2, [one]);
    assert.equal(await processFormulaJob(pool, A), true);
    assert.equal((await read(j4, one)).result.usedOperations, 0);
    const pinned = await enqueue(2, [one]);
    await ok(await save(one, 2, raw(6)));
    assert.equal(await processFormulaJob(pool, A), true);
    assert.equal((await read(pinned, one)).error_code, "STALE_RECORD");
    // A faulty formula returns a safe immutable error, never coerces a result.
    const badDefs = defs.map((d) =>
      d.key === "net" ? { ...d, source: "$gross / 0" } : d,
    );
    await ok(await publish(2, badDefs), 201);
    const j5 = await enqueue(3, [one]);
    assert.equal(await processFormulaJob(pool, A), true);
    assert.equal((await read(j5, one)).error_code, "FORMULA_ERROR");
    assert.equal((await read(j5, one)).result, null);
    assert.equal(
      (await ok(await call(admin, jobPath + "/" + j5.id))).errors,
      1,
    );
    assert.equal(
      (await ok(await call(admin, formulaPath + "/history"))).items.length,
      3,
    );
    const html = await call(
      admin,
      "/auth/formulas/jobs/" + j3.id + "/records/" + one,
    );
    assert.equal(html.status, 200);
    assert.match(await html.text(), /Explicación y diferencias/);
    const history = await pool.connect();
    try {
      await history.query("BEGIN");
      await history.query("SELECT set_config('app.institution_id',$1,true)", [
        B,
      ]);
      assert.equal(
        (
          await history.query(
            "SELECT * FROM aulentis.formula_results WHERE institution_id=$1",
            [A],
          )
        ).rowCount,
        0,
      );
      await history.query("ROLLBACK");
      await history.query("BEGIN");
      await history.query("SELECT set_config('app.institution_id',$1,true)", [
        A,
      ]);
      assert.equal(
        (
          await history.query(
            "SELECT count(*)::integer AS n FROM aulentis.formula_results WHERE job_id=$1",
            [j1.id],
          )
        ).rows[0].n,
        2,
      );
      const original = (
        await history.query(
          "SELECT values_json FROM aulentis.studio_record_revisions WHERE institution_id=$1 AND record_id=$2 ORDER BY revision DESC LIMIT 1",
          [A, one],
        )
      ).rows[0].values_json;
      assert.deepEqual(original.gross, money(0));
      assert.deepEqual(original.net, money(0));
      await assert.rejects(
        history.query(
          "UPDATE aulentis.formula_results SET result=NULL WHERE job_id=$1",
          [j1.id],
        ),
        (e) => e.code === "42501",
      );
    } finally {
      await history.query("ROLLBACK");
      history.release();
    }
    const authorized = await login(A, "admin-synthetic-a");
    const revoked = await ok(
      await call(authorized, jobPath, {
        entityId: entity,
        graphRevision: 3,
        recordIds: [two],
        idempotencyKey: randomUUID(),
      }),
      202,
    );
    await store.logout(authorized);
    assert.equal(await processFormulaJob(pool, A), true);
    const freshAdmin = await login(A, "admin-synthetic-a");
    const revokedStatus = await ok(
      await call(freshAdmin, jobPath + "/" + revoked.id),
    );
    assert.equal(revokedStatus.error_code, "STALE_AUTHORIZATION");
    assert.equal(revokedStatus.processed, 0);
    const ownJobs = await ok(await call(freshAdmin, jobPath));
    assert.ok(ownJobs.items.some((j) => j.id === j1.id));
    const landing = await call(freshAdmin, "/auth/formulas");
    assert.equal(landing.status, 200);
    assert.match(await landing.text(), /Formula synthetic/);
    // Removal and reintroduction must never recycle a retained revision.
    const p4 = await ok(
      await publish(
        3,
        defs.filter((d) => d.key !== "net"),
        freshAdmin,
      ),
      201,
    );
    assert.equal(p4.graph_revision, 4);
    const freshEnqueue = async (rev) =>
      ok(
        await call(freshAdmin, jobPath, {
          entityId: entity,
          graphRevision: rev,
          recordIds: [one],
          idempotencyKey: randomUUID(),
        }),
        202,
      );
    const removed = await freshEnqueue(4);
    assert.equal(await processFormulaJob(pool, A), true);
    const removedResult = (
      await ok(
        await call(freshAdmin, jobPath + "/" + removed.id + "/records/" + one),
      )
    ).outcome;
    assert.equal(
      removedResult.result.differences.find((d) => d.key === "net").kind,
      "removed",
    );
    const p5 = await ok(await publish(4, defs, freshAdmin), 201);
    assert.equal(p5.definitions.find((d) => d.key === "net").revision, 4);
    // A newer published schema invalidates queued work, but old explanations are retained.
    const pending = await freshEnqueue(5);
    const draft = {
      contractVersion: 1,
      entityId: entity,
      name: "Formula synthetic v2",
      sections: [{ key: "general", label: "General", fields }],
    };
    await ok(
      await call(freshAdmin, entityPath + "/draft", {
        expectedRevision: 2,
        draft,
      }),
    );
    await ok(
      await call(freshAdmin, entityPath + "/publish", { expectedRevision: 3 }),
    );
    assert.equal(await processFormulaJob(pool, A), true);
    const failed = await ok(await call(freshAdmin, jobPath + "/" + pending.id));
    assert.equal(failed.error_code, "STALE_SCHEMA");
    const preserved = (
      await ok(
        await call(freshAdmin, jobPath + "/" + j1.id + "/records/" + one),
      )
    ).outcome;
    assert.deepEqual(preserved, first);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
