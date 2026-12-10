// Browser-level AT-F05.02; uses Chrome already available on the hosted runner.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, message, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { const value = await fn(); if (value) return value; } catch { /* polling */ }
    await pause(100);
  }
  throw Error(message);
}
const port = await new Promise((resolve, reject) => {
  const listener = createServer();
  listener.once("error", reject);
  listener.listen(0, "127.0.0.1", () => {
    const value = listener.address().port;
    listener.close(() => resolve(value));
  });
});
const profile = mkdtempSync(join(tmpdir(), "aulentis-ui-"));
const chrome = process.env.CHROME_BIN ?? ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium"].find(existsSync);
assert.ok(chrome, "Chrome is required for AT-F05.02");
const children = [];
function launch(command, args) {
  const child = spawn(command, args, { detached: true, stdio: "inherit" });
  child.on("error", error => console.error(error));
  children.push(child);
  return child;
}
let socket;
try {
  launch(process.execPath, ["apps/web/node_modules/next/dist/bin/next", "start", "apps/web", "--hostname", "127.0.0.1", "--port", String(port)]);
  const url = `http://127.0.0.1:${port}/design-system`;
  await until(async () => (await fetch(url)).ok, "Next server did not start", 60000);
  launch(chrome, ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--no-first-run", "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1", `--user-data-dir=${profile}`, "about:blank"]);
  const debugPort = await until(() => readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0], "Chrome did not start");
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find(t => t.type === "page"), "No Chrome page");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    const response = JSON.parse(event.data);
    const entry = pending.get(response.id);
    if (!entry) return;
    pending.delete(response.id);
    clearTimeout(entry.timer);
    if (response.error) entry.reject(Error(response.error.message)); else entry.resolve(response.result);
  });
  function cdp(method, params = {}) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(Error("CDP timeout: " + method)); }, 10000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
    return result.result.value;
  }
  async function check(expression, message) {
    await until(() => evaluate(expression), message, 10000);
  }
  async function key(key, code, virtual, modifiers = 0) {
    const params = { key, code, windowsVirtualKeyCode: virtual, modifiers };
    await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...params, ...(key === "Enter" ? { text: "\r", unmodifiedText: "\r" } : {}) });
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...params });
  }
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await cdp("Page.navigate", { url });
  await check("document.querySelector('#toggle-theme') !== null", "Catalog not loaded");
  // SSR may precede hydration; wait for a real theme interaction.
  await until(async () => {
    if (await evaluate("document.querySelector('main').dataset.theme === 'dark'")) return true;
    await click("#toggle-theme"); return false;
  }, "Catalog did not hydrate", 15000);
  await check("getComputedStyle(document.querySelector('main')).getPropertyValue('--surface').trim() === '#1c293d'", "Dark theme not applied");
  assert.equal(await evaluate("document.querySelector('label[for=sample-name]').textContent.trim()"), "Nombre *");
  await click("#validate");
  await check("document.querySelector('#sample-name').getAttribute('aria-invalid') === 'true'", "Error state not applied");
  assert.equal(await evaluate("document.querySelector('#sample-name').getAttribute('aria-describedby')"), "sample-name-hint sample-name-error");
  await evaluate("document.querySelector('#sample-name').focus()");
  await cdp("Input.insertText", { text: "Prueba sintética" });
  await check("document.querySelector('#sample-name').value === 'Prueba sintética' && document.querySelector('#sample-name').getAttribute('aria-invalid') === 'false'", "Editing did not recover error");
  await evaluate("document.querySelector('#sample-select').focus()");
  await key("ArrowDown", "ArrowDown", 40);
  await check("document.querySelector('#sample-select').value === 'a'", "Keyboard selection failed");
  assert.equal(await evaluate("document.querySelector('#sample-select option[value=b]').disabled"), true);
  await evaluate("document.querySelector('#validate').focus()");
  await key("Tab", "Tab", 9);
  assert.equal(await evaluate("getComputedStyle(document.activeElement).outlineStyle"), "solid");
  assert.notEqual(await evaluate("document.activeElement.id"), "disabled");
  await evaluate("document.querySelector('nav button:nth-child(2)').focus()");
  await key("Enter", "Enter", 13);
  await check("document.querySelector('nav button:nth-child(2)').getAttribute('aria-current') === 'page'", "Keyboard navigation failed");
  await click("#toggle-rows");
  await check("document.querySelector('tbody').rows.length === 0 && document.querySelector('.ui-table-scroll .ui-state').textContent === 'Sin registros'", "Empty state failed");
  assert.equal(await evaluate("document.querySelector('th').scope"), "col");
  assert.equal(await evaluate("document.querySelector('caption').textContent"), "Campus ficticios");
  assert.equal(await evaluate("document.querySelector('.ui-notification.ui-error').getAttribute('role')"), "alert");
  assert.equal(await evaluate("document.querySelector('.ui-notification.ui-warning').getAttribute('role')"), "status");
  const trigger = "Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Eliminar ejemplo')";
  await evaluate(`${trigger}.focus()`);
  await key("Enter", "Enter", 13);
  await check("document.querySelector('dialog').open && document.activeElement.textContent === 'Cancelar'", "Dialog did not focus safe action");
  await key("Tab", "Tab", 9);
  assert.equal(await evaluate("document.activeElement.textContent"), "Confirmar");
  await key("Escape", "Escape", 27);
  await check("!document.querySelector('dialog').open && document.activeElement.textContent === 'Eliminar ejemplo'", "Escape/focus restoration failed");
  assert.equal(await evaluate("document.querySelector('#confirm-count').textContent"), "Confirmaciones: 0");
  await key("Enter", "Enter", 13);
  await check("document.querySelector('dialog').open && document.activeElement.textContent === 'Cancelar'", "Dialog reopening failed");
  await key("Tab", "Tab", 9);
  await key("Enter", "Enter", 13);
  await check("!document.querySelector('dialog').open && document.querySelector('#confirm-count').textContent === 'Confirmaciones: 1'", "Explicit confirmation failed");
  console.log("AT-F05.02 PASS: keyboard, native dialog, focus restoration, disabled, error, selector, table and notification semantics");
} finally {
  socket?.close();
  for (const child of children.reverse()) if (child.pid) { try { process.kill(-child.pid, "SIGTERM"); } catch { /* already stopped */ } }
  await pause(300);
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
