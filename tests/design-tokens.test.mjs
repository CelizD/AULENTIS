import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";

const css = readFileSync(new URL("../packages/ui/globals.css", import.meta.url), "utf8");
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
function tokens(selector) {
  const matches = blocks.filter((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, "").trim() === selector);
  assert.equal(matches.length, 1, selector);
  return Object.fromEntries([...matches[0][2].matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(([, key, value]) => [key, value]));
}
function luminance(hex) {
  assert.match(hex, /^#[\da-f]{6}$/i);
  const rgb = hex.slice(1).match(/../g).map((s) => parseInt(s, 16) / 255);
  return rgb.map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
  const [lo, hi] = [luminance(a), luminance(b)].sort((a, b) => a - b);
  return (hi + 0.05) / (lo + 0.05);
}
function verify(palette, a, b, minimum) {
  const ratio = contrast(palette[a], palette[b]);
  assert.ok(ratio >= minimum, `${a}/${b}: ${ratio.toFixed(2)} < ${minimum}`);
}
const light = tokens('body, [data-theme="light"], [data-theme="system"]');
const dark = tokens('[data-theme="dark"]');
const autoDark = tokens('body, [data-theme="system"]');
test("AT-F05.01: system dark exactly matches explicit dark", () => {
  assert.deepEqual(autoDark, dark);
});
for (const [mode, base, override] of [
  ["light default", light, {}],
  ["dark default", dark, {}],
  ["light teal", light, tokens('[data-brand="teal"]')],
  ["dark teal", dark, tokens('[data-theme="dark"][data-brand="teal"]')],
  ["system dark teal", autoDark, tokens('[data-theme="system"][data-brand="teal"]')],
]) {
  test(`AT-F05.01: ${mode}, text >= 4.5 and boundaries/focus >= 3`, () => {
    const p = { ...base, ...override };
    for (const bg of ["canvas", "surface", "surface-hover"]) {
      verify(p, "text", bg, 4.5);
      verify(p, "muted", bg, 4.5);
    }
    for (const bg of ["canvas", "surface"]) {
      for (const name of ["error", "success"]) verify(p, name, bg, 4.5);
      for (const name of ["border", "focus", "primary", "primary-hover"]) verify(p, name, bg, 3);
    }
    verify(p, "on-primary", "primary", 4.5);
    verify(p, "on-primary", "primary-hover", 4.5);
    verify(p, "notice-text", "notice-bg", 4.5);
    verify(p, "disabled-text", "disabled-bg", 4.5);
  });
}
test("sidebar text and focus contrast; active state has semantic markup", () => {
  const p = tokens(":root");
  for (const bg of ["sidebar", "sidebar-active"]) {
    verify(p, "sidebar-text", bg, 4.5);
    verify(p, "sidebar-focus", bg, 3);
  }
  verify(p, "sidebar-muted", "sidebar", 4.5);
  const page = readFileSync(new URL("../apps/web/src/app/page.tsx", import.meta.url), "utf8");
  const components = readFileSync(new URL("../packages/ui/components.tsx", import.meta.url), "utf8");
  assert.match(components, /aria-current=\{active === item.value \? "page" : undefined\}/);
  assert.match(page, /data-theme=\{theme\} data-brand=\{brand\}/);
  assert.match(page, /v==="default"\|\|v==="teal"/);
});
