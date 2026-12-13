import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { createRequire } from "node:module";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import {
  createSecurityStore,
  hash,
} from "@aulentis/database/security/store.mjs";
import { processExport } from "@aulentis/database/security/export-jobs.mjs";
import { serializeExport } from "../../worker/export-file.mjs";
import { inspectImport } from "../import-ingest.mjs";
const ExcelJS = createRequire(
  new URL("../../worker/package.json", import.meta.url),
)("exceljs");
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
test("AT-X04 / F07.06 XLSX import → Studio → CSV/XLSX, authorization, durable worker, idempotency, audit and stale rejection", async () => {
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
  const call = (token, path, body, headers = {}) =>
    fetch(origin + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { cookie: "aul-session=" + token, origin, ...headers },
      body,
      redirect: "manual",
    });
  const json = (token, path, data, headers = {}) =>
    call(token, path, JSON.stringify(data), {
      "content-type": "application/json",
      "x-context-binding": hash(token),
      ...headers,
    });
  const entity = randomUUID(),
    foreignEntity = randomUUID(),
    oversizedEntity = randomUUID();
  const studio = (id) => "/api/v1/studio/entities/" + id;
  const fields = [
    { key: "code", label: "Code", type: "text", required: true, maxLength: 20 },
    {
      key: "amount",
      label: "Amount",
      type: "money",
      required: true,
      currency: "MXN",
    },
    { key: "date", label: "Date", type: "date", required: true },
    {
      key: "note",
      label: "Note",
      type: "text",
      required: true,
      maxLength: 200,
    },
    {
      key: "private_note",
      label: "Private",
      type: "text",
      required: true,
      maxLength: 200,
    },
  ];
  const publish = async (token, id, fs = fields) => {
    const draft = {
      contractVersion: 1,
      entityId: id,
      name: "Synthetic export",
      sections: [
        {
          key: "general",
          label: "General",
          fields: fs.map((field) => ({ field })),
        },
      ],
    };
    assert.equal(
      (await json(token, studio(id) + "/draft", { expectedRevision: 0, draft }))
        .status,
      200,
    );
    assert.equal(
      (await json(token, studio(id) + "/publish", { expectedRevision: 1 }))
        .status,
      200,
    );
  };
  const values = (code, amountMinor, note, privateNote) => ({
    code,
    amount: { amountMinor, currency: "MXN" },
    date: "2026-12-13",
    note,
    private_note: privateNote,
  });
  const sourceRows = [
    values("0001", 1234, "quoted, synthetic", "secret-only-a"),
    values("0002", -1, "second", "hidden-other-row"),
  ];
  const createJob = (token, input) => json(token, "/api/v1/exports", input);
  const request = (extra = {}) => ({
    entityId: entity,
    idempotencyKey: randomUUID(),
    format: "csv",
    locale: "es-MX",
    ...extra,
  });
  const status = (token, id) => call(token, "/api/v1/exports/" + id);
  const download = (token, id, headers = {}) =>
    json(token, "/api/v1/exports/" + id + "/download", {}, headers);
  const work = (tenant) => processExport(pool, tenant, serializeExport);
  const enqueue = async (token, input) => {
    const r = await createJob(token, input);
    assert.equal(r.status, 202, await r.clone().text());
    return r.json();
  };
  const save = (token, id, record, revision, vals) =>
    json(token, studio(id) + "/records/" + record + "/save", {
      expectedRevision: revision,
      values: vals,
    });
  try {
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      requester = await login(A, "requester-synthetic-a"),
      weak = await login(A, "admin-synthetic-a", false);
    await publish(admin, entity);
    await publish(other, foreignEntity);
    assert.equal(
      (
        await save(
          other,
          foreignEntity,
          randomUUID(),
          0,
          values("foreign", 123, "tenant-b-only", "foreign-private"),
        )
      ).status,
      200,
    );
    const source = await serializeExport({
      format: "xlsx",
      locale: "es-MX",
      fields,
      rows: sourceRows,
    });
    const upload = (path, headers = {}) =>
      call(admin, path, source, {
        "content-type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "x-file-name": "export-fixture.xlsx",
        "x-context-binding": hash(admin),
        ...headers,
      });
    const receiptRes = await upload("/api/v1/imports");
    assert.equal(receiptRes.status, 200, await receiptRes.clone().text());
    const receipt = await receiptRes.json(),
      path = "/api/v1/imports/" + receipt.id;
    const map = {
      sheet: 1,
      header: 1,
      entity,
      schemaRevision: 2,
      expectedVersion: 0,
      columns: fields.map((f, i) => ({
        column: i + 1,
        field: f.key,
        mode:
          f.type === "money"
            ? "decimal-dot"
            : f.type === "date"
              ? "date-iso"
              : "text",
      })),
    };
    assert.equal(
      (
        await upload(path + "/mapping", {
          "x-import-mapping": JSON.stringify(map),
        })
      ).status,
      200,
    );
    const staged = await upload(path + "/stage", {
      "x-stage-options": JSON.stringify({
        mappingVersion: 1,
        naturalKeys: ["code"],
        strategy: "reject",
      }),
    });
    assert.equal(staged.status, 200);
    const batch = await staged.json();
    assert.equal(batch.valid, 2);
    const commitPath = "/api/v1/import-stages/" + batch.id + "/commit",
      payload = { stageHash: batch.stage_hash, idempotencyKey: batch.id };
    const firstCommit = await json(admin, commitPath, payload),
      retryCommit = await json(admin, commitPath, payload);
    assert.equal(firstCommit.status, 200);
    assert.equal(retryCommit.status, 200);
    assert.deepEqual(await firstCommit.json(), await retryCommit.json());
    const records = await (
      await call(admin, studio(entity) + "/records")
    ).json();
    assert.equal(records.items.length, 2);
    const first = records.items.find((r) => r.values_json.code === "0001"),
      second = records.items.find((r) => r.values_json.code === "0002");
    assert.deepEqual(first.values_json, sourceRows[0]);
    // A trusted Studio edit can contain formula-like text; exports must never execute it.
    const dangerous = ' \t=SUM(1,2)\nquoted "text"';
    const edited = { ...sourceRows[0], note: dangerous };
    assert.equal(
      (await save(admin, entity, first.record_id, first.revision, edited))
        .status,
      200,
    );
    assert.equal((await createJob(other, request())).status, 404);
    assert.equal(
      (await createJob(admin, request({ entityId: foreignEntity }))).status,
      404,
    );
    assert.equal((await createJob(weak, request())).status, 403);
    assert.equal((await createJob(requester, request())).status, 403);
    assert.equal(
      (
        await json(admin, "/api/v1/exports", request(), {
          "x-context-binding": "bad",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await json(admin, "/api/v1/exports", request(), {
          origin: "https://example.invalid",
        })
      ).status,
      403,
    );
    const req = request({
      fields: ["code", "amount", "note", "date"],
      filter: { field: "code", value: "0001" },
    });
    const csvJob = await enqueue(admin, req),
      same = await enqueue(admin, req);
    assert.equal(csvJob.id, same.id);
    assert.equal(csvJob.row_count, 1);
    assert.equal(csvJob.state, "queued");
    assert.equal(
      (await createJob(admin, { ...req, format: "xlsx" })).status,
      409,
    );
    assert.equal((await status(other, csvJob.id)).status, 404);
    assert.equal((await download(other, csvJob.id)).status, 404);
    assert.equal((await download(admin, csvJob.id)).status, 409);
    assert.equal(await work(B), false);
    assert.deepEqual((await Promise.all([work(A), work(A)])).sort(), [
      false,
      true,
    ]);
    const ready = await (await status(admin, csvJob.id)).json();
    assert.equal(ready.state, "ready");
    assert.equal(
      (await download(admin, csvJob.id, { "x-context-binding": "bad" })).status,
      409,
    );
    const csvResponse = await download(admin, csvJob.id);
    const csvRequestId = csvResponse.headers.get("x-request-id");
    assert.ok(csvRequestId);
    assert.equal(csvResponse.status, 200);
    assert.match(
      csvResponse.headers.get("content-disposition"),
      /attachment; filename="aulentis-export.csv"/,
    );
    assert.equal(csvResponse.headers.get("cache-control"), "no-store");
    const csv = Buffer.from(await csvResponse.arrayBuffer());
    assert.equal(
      createHash("sha256").update(csv).digest("hex"),
      ready.artifact_hash,
    );
    assert.match(csv.toString(), /"0001","12.34","' \t=SUM\(1,2\)/);
    assert.doesNotMatch(
      csv.toString(),
      /0002|secret-only-a|hidden-other-row|tenant-b-only/,
    );
    assert.doesNotThrow(() => inspectImport(csv, "csv"));
    const xlsxJob = await enqueue(
      admin,
      request({ format: "xlsx", fields: ["code", "amount", "note", "date"] }),
    );
    assert.equal(xlsxJob.row_count, 2);
    assert.equal(await work(A), true);
    const file = await download(admin, xlsxJob.id);
    assert.equal(file.status, 200);
    const buffer = Buffer.from(await file.arrayBuffer());
    assert.doesNotThrow(() => inspectImport(buffer, "xlsx"));
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer);
    const sheet = book.getWorksheet("Registros");
    assert.equal(sheet.rowCount, 3);
    const exported = sheet
      .getSheetValues()
      .slice(2)
      .map((r) => r.slice(1));
    assert.ok(
      exported.some(
        (r) => r[0] === "0001" && r[1] === "12.34" && r[2] === "'" + dangerous,
      ),
    );
    assert.ok(exported.some((r) => r[0] === "0002" && r[1] === "-0.01"));
    sheet.eachRow((row) =>
      row.eachCell((cell) =>
        assert.notEqual(cell.type, ExcelJS.ValueType.Formula),
      ),
    );
    const grant = {
      subject: "requester-synthetic-a",
      role: "requester",
      recordIds: [first.record_id],
      readFields: ["code", "note"],
      writeFields: [],
      canExport: true,
      expectedRevision: 0,
    };
    assert.equal(
      (await json(admin, studio(entity) + "/grants", grant)).status,
      200,
    );
    assert.equal(
      (await createJob(requester, request({ fields: ["private_note"] })))
        .status,
      403,
    );
    assert.equal(
      (
        await createJob(
          requester,
          request({
            filter: { field: "private_note", value: "secret-only-a" },
          }),
        )
      ).status,
      400,
    );
    const delegated = await enqueue(requester, request());
    assert.equal(delegated.row_count, 1);
    assert.deepEqual(delegated.fields, ["code", "note"]);
    assert.equal(await work(A), true);
    const delegatedFile = await download(requester, delegated.id);
    assert.equal(delegatedFile.status, 200);
    assert.doesNotMatch(
      await delegatedFile.text(),
      /private_note|secret-only-a|0002|hidden-other-row/,
    );
    const pending = await enqueue(requester, request());
    assert.equal(
      (
        await json(admin, studio(entity) + "/grants", {
          ...grant,
          canExport: false,
          expectedRevision: 1,
        })
      ).status,
      200,
    );
    assert.equal((await download(requester, delegated.id)).status, 403);
    assert.equal(await work(A), true); // pending job fails closed after grant revoked
    const staleJob = await enqueue(
      admin,
      request({
        fields: ["code", "amount"],
        filter: { field: "code", value: "0002" },
      }),
    );
    assert.equal(await work(A), true);
    assert.equal(
      (
        await save(admin, entity, second.record_id, second.revision, {
          ...sourceRows[1],
          amount: { amountMinor: 5, currency: "MXN" },
        })
      ).status,
      200,
    );
    assert.equal((await download(admin, staleJob.id)).status, 409);
    const expiring = await enqueue(admin, request({ fields: ["code"] }));
    assert.equal(await work(A), true);
    const privileged = createPool(process.env.TEST_DATABASE_URL);
    const fixture = await privileged.connect();
    try {
      await fixture.query("BEGIN");
      await fixture.query("SET LOCAL session_replication_role='replica'");
      await fixture.query(
        "UPDATE aulentis.export_jobs SET created_at=now()-interval '20 minutes',expires_at=now()-interval '5 minutes' WHERE institution_id=$1 AND id=$2",
        [A, expiring.id],
      );
      await fixture.query("COMMIT");
    } finally {
      fixture.release();
      await privileged.end();
    }
    assert.equal((await download(admin, expiring.id)).status, 409);
    await work(A);
    assert.equal(
      (await (await status(admin, expiring.id)).json()).state,
      "expired",
    );
    // The original session is bound, even a different valid MFA session of same actor cannot download.
    const secondSession = await login(A, "admin-synthetic-a");
    assert.equal((await status(secondSession, csvJob.id)).status, 404);
    const revoked = await enqueue(secondSession, request({ fields: ["code"] }));
    await store.logout(secondSession);
    assert.equal(await work(A), true);
    assert.equal((await download(secondSession, revoked.id)).status, 401);
    const freshAdmin = await login(A, "admin-synthetic-a");
    const ui = await call(freshAdmin, "/auth/exports?entity=" + entity);
    assert.equal(ui.status, 200);
    const html = await ui.text();
    assert.match(html, /Solicitar exportación/);
    const key = html.match(
      /name="idempotencyKey" value="([a-f0-9-]{36})"/,
    )?.[1];
    assert.ok(key);
    const form = await call(
      freshAdmin,
      "/auth/exports",
      new URLSearchParams({
        context_binding: hash(freshAdmin),
        entityId: entity,
        idempotencyKey: key,
        format: "csv",
        locale: "en-US",
        field: "code",
        value: "0001",
        q: "",
      }).toString(),
      { "content-type": "application/x-www-form-urlencoded" },
    );
    assert.equal(form.status, 303);
    const location = form.headers.get("location");
    assert.match(location, /^\/auth\/exports\/[a-f0-9-]{36}$/);
    const nativeId = location.split("/").at(-1);
    // Exercise the real opt-in worker entrypoint, not only the queue function.
    const worker = spawn(
      process.execPath,
      [fileURLToPath(new URL("../../worker/index.mjs", import.meta.url))],
      {
        env: {
          ...process.env,
          AULENTIS_MODE: "demo",
          AULENTIS_EXPORT_TEST: "1",
          AULENTIS_EXPORT_TENANT: A,
          DATABASE_URL: process.env.TEST_RUNTIME_URL,
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    worker.stdout.resume();
    worker.stderr.resume();
    const exited = once(worker, "exit");
    try {
      let state;
      for (let attempt = 0; attempt < 40; attempt++) {
        state = (await (await status(freshAdmin, nativeId)).json()).state;
        if (state !== "queued") break;
        await sleep(100);
      }
      assert.equal(state, "ready");
      const native = await call(
        freshAdmin,
        location + "/download",
        new URLSearchParams({ context_binding: hash(freshAdmin) }).toString(),
        { "content-type": "application/x-www-form-urlencoded" },
      );
      assert.equal(native.status, 200);
      assert.match(await native.text(), /"0001"/);
    } finally {
      worker.kill("SIGTERM");
      await exited;
    }
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      assert.equal(
        (
          await c.query(
            "SELECT count(*)::int n FROM aulentis.export_downloads WHERE job_id=$1 AND request_id=$2",
            [csvJob.id, csvRequestId],
          )
        ).rows[0].n,
        1,
      );
      assert.equal(
        (
          await c.query("SELECT state FROM aulentis.export_jobs WHERE id=$1", [
            pending.id,
          ])
        ).rows[0].state,
        "failed",
      );
      assert.equal(
        (
          await c.query(
            "SELECT state,artifact FROM aulentis.export_jobs WHERE id=$1",
            [revoked.id],
          )
        ).rows[0].state,
        "failed",
      );
      assert.equal(
        (
          await c.query(
            "SELECT artifact FROM aulentis.export_jobs WHERE id=$1",
            [expiring.id],
          )
        ).rows[0].artifact,
        null,
      );
      await assert.rejects(
        c.query(
          "UPDATE aulentis.export_downloads SET actor_subject=$1 WHERE job_id=$2",
          ["admin-synthetic-a", csvJob.id],
        ),
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query("SELECT * FROM aulentis.export_jobs WHERE id=$1", [
            csvJob.id,
          ])
        ).rowCount,
        0,
      );
      assert.equal(
        (
          await c.query(
            "SELECT * FROM aulentis.export_downloads WHERE job_id=$1",
            [csvJob.id],
          )
        ).rowCount,
        0,
      );
      await c.query("ROLLBACK");
    } finally {
      c.release();
    }
    // Explicit overflow is an error, never a silent truncated export.
    await publish(freshAdmin, oversizedEntity, [fields[0]]);
    for (let i = 0; i < 101; i++)
      await store.recordWrite(
        freshAdmin,
        oversizedEntity,
        randomUUID(),
        "save",
        {
          expectedRevision: 0,
          values: { code: "row-" + i },
        },
      );
    assert.equal(
      (await createJob(freshAdmin, request({ entityId: oversizedEntity })))
        .status,
      409,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
