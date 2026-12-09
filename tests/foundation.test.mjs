import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import {
  identifier,
  instant,
  money,
  pagination,
  event,
  idempotencyKey,
  errorEnvelope,
} from "@aulentis/contracts";
import { config, logRecord } from "@aulentis/runtime";
import { createApi } from "../apps/api/index.mjs";

test("AT-F01.03 contracts reject invalid input", () => {
  const id = randomUUID();
  assert.equal(identifier.parse(id), id);
  assert.throws(() => identifier.parse("not-id"));
  assert.throws(() => instant.parse("2026-02-31T00:00:00Z"));
  assert.throws(() => money.parse({ amountMinor: 1.1, currency: "MXN" }));
  assert.throws(() => money.parse({ amountMinor: 100, currency: "ZZZ" }));
  assert.throws(() =>
    money.parse({ amountMinor: Number.MAX_SAFE_INTEGER + 1, currency: "MXN" }),
  );
  assert.deepEqual(money.parse({ amountMinor: 1200, currency: "MXN" }), {
    amountMinor: 1200,
    currency: "MXN",
  });
  assert.throws(() => pagination.parse({ limit: 101 }));
  assert.equal(pagination.parse({}).limit, 25);
  assert.throws(() => idempotencyKey.parse("short"));
  assert.throws(() =>
    event.parse({
      id,
      type: "demo.created",
      version: 2,
      occurredAt: "2026-12-08T00:00:00Z",
      requestId: id,
    }),
  );
  assert.throws(() =>
    errorEnvelope.parse({
      code: "INTERNAL",
      message: "Error",
      requestId: id,
      stack: "secret",
    }),
  );
});
test("AT-F01.04 config fails closed", () => {
  assert.deepEqual(config({}), { mode: "demo", port: 3001 });
  for (const env of [
    { AULENTIS_MODE: "production" },
    { PORT: "0" },
    { PORT: "abc" },
    { PORT: "65536" },
    { PORT: "1e3" },
  ])
    assert.throws(() => config(env));
});
test("AT-F01.04/06 API readiness, correlation, redaction and shutdown", async (t) => {
  const logs = [];
  let available = true;
  const server = createApi({
    ready: () => {
      if (!available) throw new Error("secret credential");
      return true;
    },
    logger: (line) => logs.push(line),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(
    () =>
      new Promise((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  );
  const url = "http://127.0.0.1:" + server.address().port;
  const requestId = randomUUID();
  let response = await fetch(url + "/health/ready", {
    headers: { "x-request-id": requestId },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-request-id"), requestId);
  assert.equal((await response.json()).requestId, requestId);
  available = false;
  response = await fetch(url + "/health/ready");
  assert.equal(response.status, 503);
  assert.equal((await response.json()).message, "Service unavailable");
  assert.equal((await fetch(url + "/health/live")).status, 200);
  response = await fetch(url + "/secret?token=hidden", {
    headers: { "x-request-id": "credential" },
  });
  assert.equal(response.status, 404);
  assert(!JSON.stringify(await response.json()).includes("credential"));
  assert.equal(logs.length, 4);
  assert(!logs.join("").match(/secret|hidden|credential/i));
  assert(
    !logRecord({
      requestId,
      route: "live",
      status: 200,
      durationMs: 0,
      password: "secret",
    }).includes("secret"),
  );
});
test("AT-F01.06 browser demo does not import server packages or call an API", async () => {
  const { readFile } = await import("node:fs/promises");
  const page = await readFile(
    new URL("../apps/web/src/app/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /localStorage/);
  assert.match(page, /aulentis-demo-v1/);
  assert.doesNotMatch(
    page,
    /@aulentis\/(?:api|runtime|database|worker)|\bfetch\s*\(|XMLHttpRequest/,
  );
});

test("ExcelJS compatibility survives dependency overrides", async () => {
  const { createRequire } = await import("node:module");
  const requireWeb = createRequire(
    new URL("../apps/web/package.json", import.meta.url),
  );
  const { Workbook } = requireWeb("exceljs/dist/exceljs.min.js");
  const original = new Workbook();
  const sheet = original.addWorksheet("Synthetic");
  sheet.addRow(["name", "amount"]);
  sheet.addRow(["Fictitious", 12.34]);
  const loaded = new Workbook();
  await loaded.xlsx.load(await original.xlsx.writeBuffer());
  assert.equal(loaded.worksheets[0].getCell("A2").value, "Fictitious");
  assert.equal(loaded.worksheets[0].getCell("B2").value, 12.34);
});
