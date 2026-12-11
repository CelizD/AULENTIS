import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import { createSecurityStore } from "@aulentis/database/security/store.mjs";
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
const require = createRequire(
  new URL("../../web/package.json", import.meta.url),
);
const ExcelJS = require("exceljs");
test("AT-F07.01 HTTP quarantine, digest, receipt isolation and zero record writes", async () => {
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
  const upload = (
    token,
    body,
    name = "synthetic.csv",
    mime = "text/csv",
    requestOrigin = origin,
  ) =>
    fetch(origin + "/api/v1/imports", {
      method: "POST",
      headers: {
        cookie: "aul-session=" + token,
        origin: requestOrigin,
        "content-type": mime,
        "x-file-name": name,
      },
      body,
    });
  const receipt = (token, id) =>
    fetch(origin + "/api/v1/imports/" + id, {
      headers: { cookie: "aul-session=" + token },
    });
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Synthetic").addRows([["note"], ["synthetic"]]);
  const xlsx = Buffer.from(await wb.xlsx.writeBuffer());
  try {
    const admin = await login(A, "admin-synthetic-a"),
      other = await login(B, "admin-synthetic-b"),
      requester = await login(A, "requester-synthetic-a"),
      weak = await login(A, "admin-synthetic-a", false);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      const before = (
        await c.query(
          "SELECT count(*) AS n FROM aulentis.studio_record_revisions",
        )
      ).rows[0].n;
      const csv = Buffer.from("note,amount\nsynthetic,-12.50");
      assert.equal((await upload(requester, csv)).status, 403);
      assert.equal((await upload(weak, csv)).status, 403);
      assert.equal(
        (
          await upload(
            admin,
            csv,
            "synthetic.csv",
            "text/csv",
            "https://other.invalid",
          )
        ).status,
        403,
      );
      assert.equal(
        (await upload(admin, csv, "fake.xlsx", "text/csv")).status,
        415,
      );
      assert.equal(
        (await upload(admin, Buffer.from("note\n=1+1"))).status,
        400,
      );
      assert.equal(
        (
          await upload(
            admin,
            Buffer.from("d0cf11e0a1b11ae1", "hex"),
            "encrypted.xlsx",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          )
        ).status,
        415,
      );
      assert.equal((await upload(admin, Buffer.alloc(3000001))).status, 413);
      const accepted = await upload(admin, csv);
      assert.equal(accepted.status, 200);
      const uploaded = await accepted.json();
      assert.equal(
        uploaded.sha256,
        createHash("sha256").update(csv).digest("hex"),
      );
      assert.equal(uploaded.rows, 2);
      assert.equal(uploaded.cells, 4);
      assert.equal((await (await upload(admin, csv)).json()).id, uploaded.id);
      assert.equal((await receipt(other, uploaded.id)).status, 404);
      assert.equal((await receipt(requester, uploaded.id)).status, 403);
      assert.equal((await receipt(admin, uploaded.id)).status, 200);
      const ok = await upload(
        admin,
        xlsx,
        "synthetic.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      assert.equal(ok.status, 200);
      assert.equal((await ok.json()).sheets, 1);
      assert.equal(
        (
          await c.query(
            "SELECT count(*) AS n FROM aulentis.studio_record_revisions",
          )
        ).rows[0].n,
        before,
      );
      assert.equal(
        (
          await c.query(
            "SELECT count(*)::integer AS n FROM aulentis.import_receipts",
          )
        ).rows[0].n,
        2,
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [B]);
      assert.equal(
        (
          await c.query("SELECT * FROM aulentis.import_receipts WHERE id=$1", [
            uploaded.id,
          ])
        ).rowCount,
        0,
      );
      await c.query("ROLLBACK");
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.institution_id',$1,true)", [A]);
      await assert.rejects(
        c.query("DELETE FROM aulentis.import_receipts WHERE id=$1", [
          uploaded.id,
        ]),
        (e) => e.code === "42501",
      );
      await c.query("ROLLBACK");
    } finally {
      c.release();
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
});
