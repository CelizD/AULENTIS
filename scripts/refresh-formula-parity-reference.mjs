// Optional independent reference runner; executes ONLY our static synthetic formulas in a
// newly generated XLSX. No paths, spreadsheets, macros, or formula strings accepted from users.
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { corpus } from "../tests/fixtures/formula-parity-corpus.mjs";
import { corpusHash, referencePath } from "./formula-parity.mjs";
// ExcelJS is already pinned in the worker package; used only to write/read our temporary XLSX.
const ExcelJS = createRequire(
  new URL("../apps/worker/package.json", import.meta.url),
)("exceljs");
const binary = process.env.AULENTIS_CALC_BIN ?? "soffice";
function command(args) {
  const r = spawnSync(binary, args, {
    encoding: "utf8",
    timeout: 120000,
    maxBuffer: 1048576,
  });
  if (r.error || r.status !== 0) throw new Error("CALC_EXECUTION_FAILED");
  return r.stdout.trim();
}
function resultKind(o) {
  return (
    o.referenceKind ?? o.knownDifference?.reference.kind ?? o.expected.kind
  );
}
function numericText(v) {
  // The fixed reference corpus uses small finite numeric cells (<=15 significant digits).
  // No tolerances or post-calculation rounding; conversion is solely of cached numeric XML data.
  if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 1e12)
    throw new Error("INVALID_REFERENCE_NUMBER");
  const s = String(v);
  if (!/^-?\d+(?:\.\d+)?$/.test(s))
    throw new Error("REFERENCE_NUMBER_NOT_PLAIN_DECIMAL");
  return s;
}
function referenceOutcome(v, o) {
  const kind = resultKind(o);
  if (kind === "error") {
    if (!v || typeof v.error !== "string")
      throw new Error("EXPECTED_REFERENCE_ERROR");
    return { kind: "spreadsheet_error", code: v.error };
  }
  if (kind === "boolean") {
    if (typeof v !== "boolean") throw new Error("INVALID_REFERENCE_BOOLEAN");
    return { kind, value: v };
  }
  const s = numericText(v);
  if (kind === "integer") {
    if (!Number.isSafeInteger(v)) throw new Error("INVALID_REFERENCE_INTEGER");
    return { kind, value: v };
  }
  if (kind === "decimal" || kind === "number") return { kind, value: s };
  if (kind === "money") {
    // Convert the *already rounded* spreadsheet major units to integer cents using text/BigInt.
    // Fail if fractional cents remain; never round a reference to make it match.
    const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(s);
    if (!m) throw new Error("REFERENCE_MONEY_NOT_CENTS");
    const minor = BigInt(m[2]) * 100n + BigInt((m[3] ?? "").padEnd(2, "0"));
    const amountMinor = Number(m[1] ? -minor : minor);
    if (!Number.isSafeInteger(amountMinor))
      throw new Error("REFERENCE_MONEY_RANGE");
    const currency =
      o.knownDifference?.reference.value?.currency ??
      o.expected.value?.currency;
    if (!["MXN", "USD"].includes(currency))
      throw new Error("REFERENCE_CURRENCY_REQUIRED");
    return { kind, value: { amountMinor, currency } };
  }
  throw new Error("UNSUPPORTED_REFERENCE_TYPE");
}
async function refresh(mode) {
  const version = command(["--version"]);
  if (!version.startsWith("LibreOffice"))
    throw new Error("UNEXPECTED_REFERENCE_ENGINE");
  const temp = await mkdtemp(join(tmpdir(), "aulentis-parity-"));
  try {
    const input = join(temp, "input"),
      output = join(temp, "output");
    await mkdir(input);
    await mkdir(output);
    const w = new ExcelJS.Workbook();
    w.calcProperties.fullCalcOnLoad = true;
    for (const fixture of corpus) {
      const sheet = w.addWorksheet(fixture.id);
      for (const [cell, v] of Object.entries(fixture.cells))
        sheet.getCell(cell).value = v;
      for (const o of fixture.outputs)
        sheet.getCell(o.cell ?? "D5").value = { formula: o.excel };
    }
    const src = join(input, "reference.xlsx");
    await w.xlsx.writeFile(src);
    command([
      "-env:UserInstallation=" + pathToFileURL(join(temp, "profile")).href,
      "--headless",
      "--convert-to",
      "xlsx",
      "--outdir",
      output,
      src,
    ]);
    const recalculated = new ExcelJS.Workbook();
    await recalculated.xlsx.readFile(join(output, "reference.xlsx"));
    const results = {};
    for (const f of corpus) {
      const sheet = recalculated.getWorksheet(f.id);
      if (!sheet) throw new Error("MISSING_REFERENCE_SHEET");
      for (const o of f.outputs) {
        const cell = sheet.getCell(o.cell ?? "D5");
        if (
          typeof cell.formula !== "string" ||
          cell.result === undefined ||
          cell.result === null
        )
          throw new Error("NO_CACHED_REFERENCE_RESULT: " + f.id + "/" + o.key);
        results[f.id + "/" + o.key] = referenceOutcome(cell.result, o);
      }
    }
    const data = {
      version: 1,
      corpusSha256: corpusHash(),
      provenance: {
        engine: "LibreOffice Calc",
        version,
        mode: "generated-synthetic-xlsx-recalculated",
        microsoftExcelExecuted: false,
      },
      results,
    };
    if (mode === "--write")
      await writeFile(referencePath, JSON.stringify(data, null, 2) + "\n");
    else {
      const previous = JSON.parse(await readFile(referencePath, "utf8"));
      if (
        previous.corpusSha256 !== data.corpusSha256 ||
        !isDeepStrictEqual(previous.results, data.results)
      )
        throw new Error("REFERENCE_RECALCULATION_CHANGED");
    }
    console.log(
      JSON.stringify({
        engine: version,
        mode,
        comparisons: Object.keys(results).length,
        corpusSha256: data.corpusSha256,
      }),
    );
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
const [mode, ...rest] = process.argv.slice(2);
if (!["--verify", "--write"].includes(mode) || rest.length) {
  console.error(
    "Usage: node scripts/refresh-formula-parity-reference.mjs --verify|--write",
  );
  process.exitCode = 1;
} else
  try {
    await refresh(mode);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
