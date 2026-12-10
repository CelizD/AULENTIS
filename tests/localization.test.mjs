import { test } from "node:test";
import assert from "node:assert/strict";
import { translate, formatMoney, formatInstant, formatCount, localizeDemoMessage } from "../packages/ui/localization.mjs";
test("AT-F05.05: bilingual labels and pluralization", () => {
  assert.equal(translate("es-MX","Inicio","Home"), "Inicio");
  assert.equal(translate("en-US","Inicio","Home"), "Home");
  assert.equal(formatCount(1,"es-MX","registro","registros"),"1 registro");
  assert.equal(formatCount(0,"en-US","record","records"),"0 records");
});
test("AT-F05.05: currency code explicit, exact minor units not mutated", () => {
  const cents = 12575;
  for (const locale of ["es-MX","en-US"]) {
    for (const currency of ["MXN","USD"]) {
      const formatted = formatMoney(cents,locale,currency);
      assert.ok(formatted.includes(currency));
      assert.ok(formatted.includes("125.75"));
    }
  }
  assert.equal(cents,12575);
  assert.throws(()=>formatMoney(1.5,"es-MX","MXN"));
});
test("AT-F05.05: instant timezone explicit and not machine dependent", () => {
  const instant="2026-12-09T08:00:00.000Z";
  assert.match(formatInstant(instant,"es-MX","America/Tijuana"),/America\/Tijuana/);
  assert.match(formatInstant(instant,"en-US","UTC"),/UTC/);
  assert.notEqual(formatInstant(instant,"en-US","UTC"),formatInstant(instant,"en-US","America/Tijuana"));
  assert.throws(()=>formatInstant("invalid","en-US","UTC"));
});

test("AT-F05.05: demo validation is localized without translating user labels or stored values", () => {
  assert.equal(localizeDemoMessage("Importe inválido: máximo dos decimales","en-US"),"Invalid amount: at most two decimal places");
  assert.equal(localizeDemoMessage("Presupuesto del área: requerido","en-US"),"Presupuesto del área: required");
  assert.equal(localizeDemoMessage("Registro inexistente","es-MX"),"Registro inexistente");
  assert.equal(localizeDemoMessage("unexpected internal detail","en-US"),"The operation could not be completed. Review your input and try again.");
});

test("AT-F05.05: notification labels use active locale and correct singular/plural", () => {
  assert.equal(localizeDemoMessage("Borrador creado.","en-US"),"Draft created.");
  assert.equal(localizeDemoMessage("1 borradores importados.","es-MX"),"1 borrador importado.");
  assert.equal(localizeDemoMessage("2 borradores importados.","en-US"),"2 drafts imported.");
});
