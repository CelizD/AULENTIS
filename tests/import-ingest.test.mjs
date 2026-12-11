import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { crc32, deflateRawSync } from "node:zlib";
import {
  inspectImport,
  importFormat,
  ingestLimits,
} from "../apps/api/import-ingest.mjs";
const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const ExcelJS = require("exceljs");
const reject = (fn, status, code) =>
  assert.throws(
    fn,
    (e) => e.status === status && (!code || e.message === code),
  );
function archive(parts, { flags = 0, sizeOverride } = {}) {
  const local = [],
    central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(parts)) {
    const n = Buffer.from(name),
      raw = Buffer.from(text),
      packed = deflateRawSync(raw),
      size = sizeOverride ?? raw.length,
      crc = crc32(raw);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(flags, 6);
    h.writeUInt16LE(8, 8);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(packed.length, 18);
    h.writeUInt32LE(size, 22);
    h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(flags, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(packed.length, 20);
    c.writeUInt32LE(size, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    local.push(h, n, packed);
    central.push(c, n);
    offset += h.length + n.length + packed.length;
  }
  const directory = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(Object.keys(parts).length, 8);
  end.writeUInt16LE(Object.keys(parts).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
test("AT-F07.01 CSV UTF-8, signed numbers, quoting, strict MIME and limits", () => {
  const data = Buffer.from('note,amount\r\n"synthetic, row",-12.30\r\n');
  const result = inspectImport(data, "csv");
  assert.deepEqual([result.rows, result.columns, result.cells], [2, 2, 4]);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
  assert.equal(importFormat("synthetic.CSV", "text/csv"), "csv");
  reject(() => importFormat("file.xlsm", "application/vnd.ms-excel"), 415);
  reject(() => importFormat("file.csv", "application/zip"), 415);
  reject(() => inspectImport(Buffer.from([0xff, 0xfe]), "csv"), 400);
  reject(
    () => inspectImport(Buffer.from("a,=1+1"), "csv"),
    400,
    "ACTIVE_CONTENT_REJECTED",
  );
  reject(() => inspectImport(Buffer.from('a,"unterminated'), "csv"), 400);
  reject(
    () =>
      inspectImport(Buffer.from("a,b,c"), "csv", ingestLimits({ columns: 2 })),
    413,
  );
  reject(
    () =>
      inspectImport(Buffer.from("a\nb\nc"), "csv", ingestLimits({ rows: 2 })),
    413,
  );
  reject(
    () =>
      inspectImport(Buffer.from("abcd"), "csv", ingestLimits({ cellChars: 2 })),
    413,
  );
  reject(() => inspectImport(Buffer.alloc(3_000_001), "csv"), 413);
  assert.throws(() => ingestLimits({ compressed: 3000001 }));
});
test("AT-F07.01 real multi-sheet XLSX, formulas in non-first sheet rejected", async () => {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("one").addRows([
    ["note", "amount"],
    ["synthetic", -12],
  ]);
  wb.addWorksheet("two").addRow(["second"]);
  const data = Buffer.from(await wb.xlsx.writeBuffer());
  const result = inspectImport(data, "xlsx");
  assert.deepEqual(
    [result.sheets, result.rows, result.columns, result.cells],
    [2, 3, 2, 5],
  );
  reject(() => inspectImport(data, "xlsx", ingestLimits({ sheets: 1 })), 413);
  reject(
    () => inspectImport(data, "xlsx", ingestLimits({ expanded: 1000 })),
    413,
  );
  wb.getWorksheet("two").getCell("A2").value = { formula: "1+1", result: 2 };
  reject(() => inspectImport(Buffer.from(data), "csv"), 415);
  const bad = Buffer.from(await wb.xlsx.writeBuffer());
  reject(() => inspectImport(bad, "xlsx"), 400, "ACTIVE_CONTENT_REJECTED");
});
test("AT-F07.01 malformed archives, encrypted, traversal, macro and expansion fail closed", () => {
  const base = {
    "[Content_Types].xml":
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  };
  reject(
    () => inspectImport(archive({ "xl/vbaProject.bin": "macro" }), "xlsx"),
    400,
    "ACTIVE_CONTENT_REJECTED",
  );
  reject(
    () => inspectImport(archive({ "../escape.xml": "x" }), "xlsx"),
    400,
    "ACTIVE_CONTENT_REJECTED",
  );
  reject(() => inspectImport(archive(base, { flags: 1 }), "xlsx"), 400);
  reject(
    () => inspectImport(Buffer.from("d0cf11e0a1b11ae100", "hex"), "xlsx"),
    415,
  );
  reject(
    () => inspectImport(archive(base, { sizeOverride: 13_000_000 }), "xlsx"),
    413,
  );
  reject(
    () =>
      inspectImport(
        archive(
          { "[Content_Types].xml": "a".repeat(10000) },
          { sizeOverride: 5 },
        ),
        "xlsx",
      ),
    400,
  );
  const bad = archive(base);
  bad[31] ^= 1;
  reject(() => inspectImport(bad, "xlsx"), 400);
  const skeleton = {
    "[Content_Types].xml":
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    "_rels/.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
    "xl/workbook.xml":
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>',
    "xl/_rels/workbook.xml.rels":
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
  };
  reject(
    () =>
      inspectImport(
        archive({
          ...skeleton,
          "xl/_rels/workbook.xml.rels":
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship TargetMode="External" Target="https://example.invalid" Type="http://example.invalid/worksheet"/></Relationships>',
        }),
        "xlsx",
      ),
    400,
    "ACTIVE_CONTENT_REJECTED",
  );
  reject(
    () =>
      inspectImport(
        archive({
          ...skeleton,
          "xl/workbook.xml":
            '<!DOCTYPE workbook [<!ENTITY x SYSTEM "file:///tmp/not-real">]><workbook>&x;</workbook>',
        }),
        "xlsx",
      ),
    400,
    "ACTIVE_CONTENT_REJECTED",
  );
});

test("AT-F07.01 streamed upload is bounded and quarantine is cleaned on success and rejection", async () => {
  const { createServer } = await import("node:http");
  const { once } = await import("node:events");
  const { readdir } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { quarantineImport } = await import("../apps/api/import-ingest.mjs");
  const dirs = async () =>
    (await readdir(tmpdir())).filter((s) => s.startsWith("aul-ingest-")).sort();
  const before = await dirs();
  const server = createServer(async (req, res) => {
    try {
      const result = await quarantineImport(
        req,
        "csv",
        ingestLimits({ compressed: 128 }),
      );
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.writeHead(e.status ?? 503);
      res.end(e.message);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  try {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(Buffer.from("name,"));
        controller.enqueue(Buffer.from("count\nsample,1"));
        controller.close();
      },
    });
    const accepted = await fetch(url, {
      method: "POST",
      body: stream,
      duplex: "half",
    });
    assert.equal(accepted.status, 200);
    assert.equal(
      (await accepted.json()).sha256,
      inspectImport(Buffer.from("name,count\nsample,1"), "csv").sha256,
    );
    assert.deepEqual(await dirs(), before);
    const bad = await fetch(url, { method: "POST", body: "name\n=1+1" });
    assert.equal(bad.status, 400);
    await bad.text();
    assert.deepEqual(await dirs(), before);
    const oversized = await fetch(url, {
      method: "POST",
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(Buffer.alloc(129, 65));
          controller.close();
        },
      }),
      duplex: "half",
    });
    assert.equal(oversized.status, 413);
    await oversized.text();
    assert.deepEqual(await dirs(), before);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
