// Browser-level AT-F05.02; uses Chrome already available on the hosted runner.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { institutionalShell, institutionStyleHash } from "../apps/api/institution-shell.mjs";
import { renderDashboard } from "../apps/api/admin.mjs";
import { renderWorkflowEditor, workflowScriptHash } from "../apps/api/workflow-ui.mjs";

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
let shellServer;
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
  // AT-F05.03: real grouped form, retained input, validation focus and retry.
  const capture = "#capture-example";
  await evaluate("document.querySelector('#capture-example-name').focus()");
  await cdp("Input.insertText", { text: "Registro de prueba" });
  await click(capture + " button[type=submit]");
  await check("document.activeElement.id === 'capture-example-amount' && document.activeElement.getAttribute('aria-invalid') === 'true'", "First invalid field was not focused");
  assert.equal(await evaluate("document.querySelector('#capture-example-name').value"), "Registro de prueba");
  await cdp("Input.insertText", { text: "12.50" });
  await evaluate("document.querySelector('#capture-example-campus').focus()");
  await key("ArrowDown", "ArrowDown", 40);
  await check("document.querySelector('#capture-example-campus').value === 'a'", "Capture selection failed");
  await click(capture + " button[type=submit]");
  await check("document.querySelector('#capture-example [role=alert]').textContent.includes('Reintenta') && document.activeElement.getAttribute('role') === 'alert'", "Save failure not focused");
  assert.equal(await evaluate("document.querySelector('#capture-example-name').value"), "Registro de prueba");
  assert.equal(await evaluate("document.querySelector('#capture-example-amount').value"), "12.50");
  assert.equal(await evaluate("document.querySelector('#capture-example-campus').value"), "a");
  assert.equal(await evaluate("document.querySelector('#capture-saved').textContent"), "Guardados: 0");
  await click(capture + " button[type=submit]");
  await check("document.querySelector('#capture-saved').textContent === 'Guardados: 1' && document.querySelector('#capture-example-name').value === ''", "Retry did not clear only after success");
  const t = "#records-example";
  const summary = "document.querySelector('#records-example-summary').textContent";
  const next = t + " .ui-pagination button:last-child";
  const previous = t + " .ui-pagination button:first-child";
  assert.equal(await evaluate("document.querySelectorAll('#records-example tbody tr').length"), 10);
  await click(next);
  await check(summary + ".includes('Página 2 de 3')", "Second page not shown");
  await click(next);
  await check(summary + ".includes('Página 3 de 3') && document.querySelectorAll('#records-example tbody tr').length === 3", "Last page not bounded");
  assert.equal(await evaluate("document.querySelector('#records-example .ui-pagination button:last-child').disabled"), true);
  await click(previous);
  await check(summary + ".includes('Página 2 de 3')", "Previous page failed");
  await evaluate("document.querySelector('#records-example-filter').focus()");
  await key("ArrowDown", "ArrowDown", 40);
  await check(summary + ".includes('12 de 23 registros · Página 1 de 2')", "Filter did not reset page");
  await evaluate("document.querySelector('#records-example-sort').focus()");
  await key("ArrowDown", "ArrowDown", 40);
  await check("document.querySelector('#records-example tbody tr td').textContent === 'Área 23'", "Descending sorting failed");
  await evaluate("document.querySelector('#records-example-search').focus()");
  await cdp("Input.insertText", { text: "area 02" });
  await check("document.querySelector('#records-example .ui-table-scroll .ui-state').textContent === 'Sin resultados para los filtros'", "Filtered empty state not shown");
  await evaluate("document.querySelector('#records-example-filter').focus()");
  await key("ArrowUp", "ArrowUp", 38);
  await check(summary + ".includes('1 de 23 registros') && document.querySelector('#records-example tbody tr td').textContent === 'Área 02'", "Accent-insensitive search or filter composition failed");
  await click("#pattern-load");
  await check("document.querySelector('#records-example').getAttribute('aria-busy') === 'true' && !document.querySelector('#records-example table')", "Loading state exposes stale data");
  await click("#pattern-error");
  await check("document.querySelector('#records-example [role=alert]').textContent.includes('Error simulado') && !document.querySelector('#records-example table')", "Error state missing");
  await click("#records-example .ui-state button");
  await check(summary + ".includes('1 de 23 registros')", "Retry failed to retain query");
  console.log("AT-F05.03 PASS: grouped form, errors and retained values, focus, retry, search/filter/sort, pagination, empty/loading/error states");

  // Actual demo integration (not just the catalog). Use isolated browser storage.
  await cdp("Page.navigate", { url: new URL("/", url).href });
  await check("document.querySelector('.sidebar nav') !== null", "Demo not loaded");
  await until(async () => {
    if (await evaluate("document.querySelector('.ui-capture button[type=submit]')?.disabled === false")) return true;
    await evaluate("Array.from(document.querySelectorAll('.sidebar nav button')).find(b=>b.textContent==='Aplicaciones')?.click()");
    return false;
  }, "Demo capture did not hydrate", 15000);
  await evaluate("document.querySelector('.ui-capture button[type=submit]').click()");
  await check("document.activeElement.getAttribute('aria-invalid') === 'true' && document.activeElement.name.endsWith('-concepto')", "Domain validation/focus integration failed");
  await cdp("Input.insertText", { text: "Solicitud sintética" });
  await evaluate("document.querySelector('.ui-capture input[name$=departamento]').focus()");
  await cdp("Input.insertText", { text: "Finanzas" });
  await evaluate("document.querySelector('.ui-capture input[name$=importe]').focus()");
  await cdp("Input.insertText", { text: "invalid" });
  await evaluate("document.querySelector('.ui-capture button[type=submit]').click()");
  await check("document.activeElement.name.endsWith('-importe') && document.activeElement.getAttribute('aria-invalid') === 'true'", "Money validation did not focus field");
  assert.equal(await evaluate("document.querySelector('.ui-capture input[name$=concepto]').value"), "Solicitud sintética");
  await evaluate("document.activeElement.select()");
  await cdp("Input.insertText", { text: "125.75" });
  await evaluate("window.originalSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function(){throw new Error('synthetic failure')}");
  await evaluate("document.querySelector('.ui-capture button[type=submit]').click()");
  await check("document.querySelector('.ui-capture [role=alert]').textContent.includes('No se pudo guardar') && document.querySelector('.ui-capture input[name$=importe]').value === '125.75' && document.querySelector('#application-records tbody').rows.length === 0", "Storage failure lost input or wrote partial row");
  await evaluate("Storage.prototype.setItem = window.originalSetItem");
  await evaluate("document.querySelector('.ui-capture button[type=submit]').click()");
  await check("document.querySelector('#application-records tbody tr td').textContent === 'Solicitud sintética'", "Validated demo write not visible");
  assert.equal(await evaluate("document.querySelector('#application-records tbody tr:nth-child(1) td:nth-child(3)').textContent"), "125.75");
  console.log("AT-F05.03 PASS: domain validation and actual local demo write");
  const captureDir = "artifacts/f05";
  mkdirSync(captureDir, {recursive:true});
  async function screenshot(name) {
    const {cssContentSize} = await cdp("Page.getLayoutMetrics");
    const shot = await cdp("Page.captureScreenshot",{format:"png",captureBeyondViewport:true,clip:{x:0,y:0,width:Math.ceil(cssContentSize.width),height:Math.ceil(cssContentSize.height),scale:1}});
    writeFileSync(join(captureDir,name+".png"),Buffer.from(shot.data,"base64"));
  }
  const ax = await cdp("Accessibility.getFullAXTree");
  await click(".ui-capture button[type=submit]");
  await check("document.querySelector(\".ui-capture [aria-invalid=true]\")!==null", "Expected validation error before locale switch");
  assert.ok(ax.nodes.some(n=>n.role?.value==="main"&&!n.ignored));
  assert.ok(ax.nodes.some(n=>n.role?.value==="navigation"&&!n.ignored));
  await evaluate("document.querySelector('#demo-locale').focus()");
  await key("ArrowDown","ArrowDown",40);
  await check("document.querySelector('.shell').lang==='en-US' && document.querySelector('main h1').textContent==='Applications' && document.querySelector('#application-records tbody tr td').textContent==='Solicitud sintética'","Locale change modified view or record");
  assert.equal(await evaluate("document.querySelector('#application-records tbody tr:nth-child(1) td:nth-child(3)').textContent"),"125.75");
  await check("document.querySelector('#application-records-summary').textContent.includes('records')","Table labels did not translate");
  await check("document.documentElement.lang===\"en-US\" && document.querySelector(\".ui-capture [id$=-concepto-error]\")?.textContent.includes(\"required\")", "Document language or outstanding field error failed to translate");
  await evaluate("document.querySelector('#demo-locale').focus()");
  await key("ArrowUp","ArrowUp",38);
  await check("document.querySelector('.shell').lang==='es-MX' && document.querySelector('main h1').textContent==='Aplicaciones'","Spanish recovery failed");
  await check("document.documentElement.lang===\"es-MX\" && document.querySelector(\".ui-capture [id$=-concepto-error]\")?.textContent.includes(\"requerido\")", "Spanish field error or document language failed to recover");
  console.log("AT-F05.05 PASS: locale changes labels and outstanding validation while preserving domain values");
  // AT-F05.06: inspect exposed accessibility names and persist objective evidence.
  const axEvidence = [];
  async function auditNames(label) {
    const tree = await cdp("Accessibility.getFullAXTree");
    const roles = new Set(["button", "link", "textbox", "searchbox", "combobox", "checkbox", "spinbutton"]);
    const controls = tree.nodes.filter(n => !n.ignored && roles.has(n.role?.value));
    const missing = controls.filter(n => !String(n.name?.value ?? "").trim());
    const unnamedDom=await evaluate("Array.from(document.querySelectorAll('input:not([type=hidden]),select,textarea')).filter(e=>e.getClientRects().length&&!e.labels?.length&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')).map(e=>e.id||e.tagName)");
    assert.deepEqual(unnamedDom,[],label+": unnamed native controls");
    assert.equal(missing.length, 0, label + ": unnamed accessibility controls " + JSON.stringify(missing.map(n => n.role?.value)));
    assert.ok(tree.nodes.some(n => !n.ignored && n.role?.value === "main"), label + ": missing main landmark");
    const ids = await evaluate("Array.from(document.querySelectorAll('[id]')).map(e=>e.id)");
    assert.equal(new Set(ids).size, ids.length, label + ": duplicate IDs");
    axEvidence.push({label, controls:controls.length, unnamed:missing.length, roles:[...new Set(controls.map(n=>n.role.value))]});
  }
  for (const width of [360, 768, 1280]) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height: 820, deviceScaleFactor: 1, mobile: false });
    await check("document.documentElement.scrollWidth <= innerWidth + 1", "Layout overflows at " + width);
    for (const section of ["Inicio", "Aplicaciones", "Studio", "Importar Excel", "Flujos", "Herramientas", "Configuración"]) {
      await evaluate(`Array.from(document.querySelectorAll('.sidebar nav button')).find(b=>b.textContent===${JSON.stringify(section)}).click()`);
      await check(`document.querySelector('main h1').textContent===${JSON.stringify(section)} && document.documentElement.scrollWidth<=innerWidth+1`, "Route not responsive: " + section + " " + width);
      await auditNames(section + "@" + width);
      if (width===360 && section==="Aplicaciones") {
        await check("document.querySelector(\"#application-records .ui-table-scroll\").scrollWidth>document.querySelector(\"#application-records .ui-table-scroll\").clientWidth && document.querySelector(\"#application-records th\").getBoundingClientRect().width>=90", "Mobile table must scroll without crushing columns");
        await evaluate("document.querySelector(\"#application-records .ui-table-scroll\").focus()");
        await key("ArrowRight","ArrowRight",39);
        await check("document.querySelector(\"#application-records .ui-table-scroll\").scrollLeft>0", "Keyboard table scrolling failed");
        await evaluate("document.querySelector(\"#application-records .ui-table-scroll\").scrollLeft=0;document.querySelector(\"#demo-locale\").focus()");
      }
      if (width === 360 || width === 1280) await screenshot("demo-" + section.toLowerCase().replaceAll(" ", "-") + "-" + width);
    }
  }
  await screenshot("demo-desktop");
  await cdp("Emulation.setDeviceMetricsOverride",{width:360,height:820,deviceScaleFactor:1,mobile:false});
  await screenshot("demo-mobile");
  await check("document.querySelector(\".sidebar nav\").getBoundingClientRect().height<90 && document.querySelector(\".sidebar nav\").scrollWidth>document.querySelector(\".sidebar nav\").clientWidth", "Mobile navigation not compact or scrollable");
  await evaluate("document.querySelector(\".sidebar nav button:last-child\").focus()");
  await check("document.querySelector(\".sidebar nav\").scrollLeft>0", "Keyboard focus did not reveal offscreen navigation");
  // 640 CSS px at device scale 2 represents 1280 physical px at 200% magnification.
  // This verifies equivalent reflow, not a claim of OS/browser zoom or reader speech.
  await cdp("Emulation.setDeviceMetricsOverride",{width:640,height:410,deviceScaleFactor:2,mobile:false});
  await check("document.documentElement.scrollWidth<=innerWidth+1", "Equivalent 200% reflow overflow");
  await auditNames("demo@640-2x");
  await screenshot("demo-200-equivalent");
  const selectSetting = (label,value) => evaluate(`(()=>{const l=Array.from(document.querySelectorAll(\"main label\")).find(e=>e.textContent.trim().startsWith(${JSON.stringify(label)}));const s=l?.querySelector(\"select\")||document.getElementById(l?.htmlFor||\"\");s.value=${JSON.stringify(value)};s.dispatchEvent(new Event(\"change\",{bubbles:true}));})()`);
  for(const theme of ["light","dark","system"]){
    if(theme==="system") await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"dark"}]});
    await selectSetting("Tema",theme);
    for(const brand of ["default","teal"]){
      await selectSetting("Marca de demostración",brand);
      await check(`document.querySelector(".shell").dataset.theme===${JSON.stringify(theme)} && document.querySelector(".shell").dataset.brand===${JSON.stringify(brand)}`, "Theme or brand not applied");
      await check("document.documentElement.scrollWidth<=innerWidth+1","Theme reflow overflow");
      await auditNames("demo-"+theme+"-"+brand);
      await screenshot("demo-"+theme+"-"+brand);
    }
  }
  await cdp("Emulation.setEmulatedMedia",{features:[]});
  await cdp("Emulation.setDeviceMetricsOverride",{width:360,height:820,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelector('.nav-search input').focus()");
  await cdp("Input.insertText", {text:"studio"});
  await check("document.querySelectorAll('.sidebar nav button').length===1 && document.querySelector('.sidebar nav button').textContent==='Studio'", "Module search failed");
  await evaluate("document.querySelector('.demo-skip').focus()");
  await key("Enter", "Enter", 13);
  await check("document.activeElement.id==='demo-main'", "Skip link did not move focus");
  console.log("AT-F05.04 PASS: essential demo views at 360, 768, 1280, navigation search and skip link");
  // AT-F06.02: actual editor, durable local draft and isolated preview.
  await evaluate("Array.from(document.querySelectorAll('.sidebar nav button')).find(b=>b.textContent==='Studio').click()");
  await check("document.querySelector('#studio-save')?.disabled===false","Studio editor not ready");
  const legacyBefore=await evaluate("localStorage.getItem('aulentis-demo-v1')");
  await evaluate("document.querySelector('#studio-name').focus();document.querySelector('#studio-name').select()");
  await cdp("Input.insertText",{text:"Borrador sintético"});
  await evaluate("Array.from(document.querySelectorAll('#studio-editor button')).find(b=>b.textContent==='Bajar campo'&&!b.disabled).click()");
  await check("document.querySelector('#studio-field-0-0-key').value==='enabled'","Field order did not change");
  await click("#studio-add-section");
  await check("document.querySelector('#studio-field-1-0-source')!==null","Section not created");
  const setStudioSelect=(selector,value)=>evaluate(`(()=>{const s=document.querySelector(${JSON.stringify(selector)});s.value=${JSON.stringify(value)};s.dispatchEvent(new Event("change",{bubbles:true}));})()`);
  await setStudioSelect("#studio-field-1-0-source","enabled");
  await check("document.querySelector('#studio-condition-value-1-0')!==null","Condition not configured");
  const conditionalKey=await evaluate("document.querySelector('#studio-field-1-0-key').value");
  const conditionalSelector="#studio-preview-"+conditionalKey;
  await check(`!document.querySelector(${JSON.stringify(conditionalSelector)})`,"Conditional field visible without controller value");
  await setStudioSelect("#studio-preview-enabled","true");
  await check(`document.querySelector(${JSON.stringify(conditionalSelector)})!==null`,"Conditional field did not appear");
  await setStudioSelect("#studio-preview-enabled","false");
  await check(`!document.querySelector(${JSON.stringify(conditionalSelector)})`,"Conditional field did not hide");
  await click("#studio-save");
  await check("document.querySelector('#studio-editor [role=status]')?.textContent.includes('Borrador guardado')","Draft did not save");
  assert.equal(await evaluate("localStorage.getItem('aulentis-demo-v1')"),legacyBefore);
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('aulentis-studio-draft-v1')).sections[0].fields[0].field.key"),"enabled");
  await screenshot("studio-editor-saved");
  await cdp("Page.reload");
  await check("document.querySelector('.sidebar nav')!==null","Demo reload failed");
  await until(async()=>{if(await evaluate("document.querySelector('#studio-save')?.disabled===false"))return true;await evaluate("Array.from(document.querySelectorAll('.sidebar nav button')).find(b=>b.textContent==='Studio')?.click()");return false;},"Studio draft recovery failed",15000);
  await check("document.querySelector('#studio-name').value==='Borrador sintético' && document.querySelector('#studio-field-0-0-key').value==='enabled' && document.querySelector('#studio-field-1-0-source').value==='enabled'","Saved draft order or visibility not restored");
  assert.equal(await evaluate("localStorage.getItem('aulentis-demo-v1')"),legacyBefore);
  console.log("AT-F06.02 PASS: editable order, conditional preview, draft recovery, zero record writes");

  // Render the same authenticated shell template with fictional context; actual
  // authenticated permission enforcement is tested separately by test:db.
  const fixture = {institution:{id:"demo",name:"AULENTIS Institución de demostración"},campuses:[{id:"a",name:"Campus Centro"},{id:"b",name:"Campus Norte"}],campus_id:"a",role:"admin",mfa:true};
  const flowId="00000000-0000-4000-8000-000000000099";
  const flowDraft={contractVersion:1,entityId:"00000000-0000-4000-8000-000000000001",schemaRevision:2,name:"Flujo de prueba",nodes:[{id:"inicio",type:"start",label:"Inicio",config:{}},{id:"fin",type:"end",label:"Fin <img src=x onerror=alert(1)>",config:{}}],edges:[{from:"inicio",to:"fin",route:"next"}]};
  const flowVersion={workflow_id:flowId,revision:1,entity_id:flowDraft.entityId,schema_revision:2,state:"draft",snapshot:flowDraft,created_at:""};
  const flowDetail={latest:flowVersion,history:[flowVersion],fields:[],currentSchemaRevision:2,validation:{valid:true,code:null,nodeId:null}};
  let capturedWorkflow=null;
  shellServer = createHttpServer(async(req,res)=>{
    if(req.method==="POST"&&req.url==="/auth/workflows/"+flowId+"/draft"){
      let body="";for await(const part of req)body+=part;
      capturedWorkflow=JSON.parse(new URLSearchParams(body).get("payload"));
      res.writeHead(200,{"Content-Type":"text/plain"});res.end("Synthetic draft received");return;
    }
    const flow=req.url==="/auth/workflows/"+flowId;
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src "+institutionStyleHash+"; form-action 'self'; base-uri 'none'"+(flow?"; script-src "+workflowScriptHash:"")});
    const html=flow?renderWorkflowEditor(flowId,flowDraft,1,"synthetic",flowDetail,[]):renderDashboard(fixture,"synthetic");
    res.end(institutionalShell(html,fixture,flow?"/auth/workflows":"/auth/context","","es-MX",flow));
  });
  await new Promise(resolve=>shellServer.listen(0,"127.0.0.1",resolve));
  await cdp("Page.navigate",{url:"http://127.0.0.1:"+shellServer.address().port+"/auth/context"});
  await check("document.querySelector('.shell-context')?.textContent.includes('Campus Centro')","Institution context missing");
  for(const width of [360,768,1280]){
    await cdp("Emulation.setDeviceMetricsOverride",{width,height:820,deviceScaleFactor:1,mobile:false});
    await check("document.documentElement.scrollWidth<=innerWidth+1 && getComputedStyle(document.querySelector('.institution-shell')).display==='grid'","Institution shell overflow or CSP blocked styles at "+width);
  }
  await screenshot("institution-desktop");
  await cdp("Emulation.setDeviceMetricsOverride",{width:360,height:820,deviceScaleFactor:1,mobile:false});
  await screenshot("institution-mobile");
  await check("document.querySelector(\".shell-nav ul\").getBoundingClientRect().height<90 && document.querySelector(\".shell-nav ul\").scrollWidth>document.querySelector(\".shell-nav ul\").clientWidth", "Institution navigation not compact");
  await evaluate("document.querySelector(\".shell-nav li:last-child a\").focus()");
  await check("document.querySelector(\".shell-nav ul\").scrollLeft>0", "Institution keyboard focus did not reveal links");
  await cdp("Emulation.setDeviceMetricsOverride",{width:640,height:410,deviceScaleFactor:2,mobile:false});
  await check("document.documentElement.scrollWidth<=innerWidth+1", "Institution 200% equivalent reflow overflow");
  await auditNames("institution@640-2x");
  await screenshot("institution-200-equivalent");
  await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"dark"}]});
  await check("getComputedStyle(document.documentElement).colorScheme===\"dark\"","Institution dark preference not applied");
  await auditNames("institution-dark");
  await screenshot("institution-dark");
  await cdp("Emulation.setDeviceMetricsOverride",{width:360,height:820,deviceScaleFactor:1,mobile:false});
  const institutionAx=await cdp("Accessibility.getFullAXTree");
  assert.ok(institutionAx.nodes.some(n=>n.role?.value==="main"&&!n.ignored));
  assert.ok(institutionAx.nodes.some(n=>n.role?.value==="combobox"&&!n.ignored));
  assert.equal(await evaluate("document.querySelector('select[name=campus_id]').value"),"a");
  await evaluate("document.querySelector('.skip-link').focus()");
  await key("Enter","Enter",13);
  await check("document.activeElement.id==='institution-main'","Institution skip focus failed");
  console.log("AT-F05.04 PASS: authenticated shell template responsive and CSP styling applied");
  await auditNames("institution@360");
  // AT-F09.01: actual visual editor script under its exact CSP hash, no backend mock
  // claiming authorization; persisted API behavior is verified by the PostgreSQL test.
  await cdp("Emulation.setEmulatedMedia",{features:[]});
  await cdp("Page.navigate",{url:"http://127.0.0.1:"+shellServer.address().port+"/auth/workflows/"+flowId});
  await check("document.querySelector('#workflow-editor')?.hidden===false","Workflow editor did not initialize under CSP");
  await check("document.querySelectorAll('#workflow-diagram rect').length===2 && document.querySelectorAll('#workflow-nodes img').length===0","Diagram nodes or safe rendering failed");
  await check("!document.querySelector('#workflow-publish-button').disabled","Valid saved draft should be publishable");
  await evaluate("document.querySelector('#workflow-node-id').focus()");
  await cdp("Input.insertText",{text:"revision"});
  await evaluate("document.querySelector('#workflow-node-label').focus()");
  await cdp("Input.insertText",{text:"Revisión"});
  await setStudioSelect("#workflow-node-type","approval");
  await check("document.querySelector('#workflow-setting').value==='reviewer'","Approval role missing");
  await evaluate("document.querySelector('#workflow-node-submit').focus()");
  await key("Enter","Enter",13);
  await check("document.querySelectorAll('#workflow-diagram rect').length===3 && document.querySelector('#workflow-publish-button').disabled","Adding node should invalidate unsaved publication");
  await evaluate("document.querySelector('#workflow-edges button').click()");
  await setStudioSelect("#workflow-edge-from","inicio");await setStudioSelect("#workflow-edge-to","revision");
  await click("#workflow-edge-form button");
  await setStudioSelect("#workflow-edge-from","revision");await setStudioSelect("#workflow-edge-route","approve");await setStudioSelect("#workflow-edge-to","fin");await click("#workflow-edge-form button");
  await setStudioSelect("#workflow-edge-route","reject");await click("#workflow-edge-form button");
  await check("document.querySelectorAll('#workflow-edges li').length===3 && document.querySelectorAll('#workflow-diagram .workflow-line').length===3","Visual routes not reflected");
  for(const width of [360,768,1280]){
    await cdp("Emulation.setDeviceMetricsOverride",{width,height:820,deviceScaleFactor:1,mobile:false});
    await check("document.documentElement.scrollWidth<=innerWidth+1","Workflow editor reflow overflow "+width);
    await auditNames("workflow@"+width);
  }
  await screenshot("workflow-editor-desktop");
  await cdp("Emulation.setDeviceMetricsOverride",{width:360,height:820,deviceScaleFactor:1,mobile:false});
  await screenshot("workflow-editor-mobile");
  await click("#workflow-save-button");
  await until(()=>capturedWorkflow,"Editor did not submit draft");
  assert.equal(capturedWorkflow.expectedRevision,1);
  assert.equal(capturedWorkflow.draft.nodes.find(n=>n.id==="revision").config.separation,true);
  assert.equal(capturedWorkflow.draft.edges.length,3);
  console.log("AT-F09.01 PASS: CSP-bound visual editor, keyboard action, inert user labels, routes, responsive layout and draft submission");
  writeFileSync(join(captureDir,"accessibility-audit.json"), JSON.stringify({scope:"Synthetic browser accessibility tree; not a screen-reader certification",checks:axEvidence},null,2));
  console.log("AT-F05.06 PASS: named controls, main landmarks, unique IDs and screenshots");


} finally {
  socket?.close();
  shellServer?.close();
  for (const child of children.reverse()) if (child.pid) { try { process.kill(-child.pid, "SIGTERM"); } catch { /* already stopped */ } }
  await pause(300);
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
