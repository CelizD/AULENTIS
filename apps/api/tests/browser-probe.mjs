// Disposable Chromium only. No page contents, credentials, cookies or CDP payloads logged.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn, label) {
  for (let i = 0; i < 120; i++) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {}
    await delay(250);
  }
  throw new Error("Browser timeout: " + label);
}
export async function browserLogin({
  origin,
  issuer,
  tenant,
  username,
  password,
}) {
  const dir = await mkdtemp(join(tmpdir(), "aulentis-browser-"));
  const chrome = spawn(
    process.env.TEST_CHROME_BIN ?? "google-chrome",
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--disable-background-networking",
      "--remote-debugging-port=0",
      "--user-data-dir=" + dir,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let failed = false;
  chrome.on("error", () => {
    failed = true;
  });
  let ws, evaluate;
  try {
    const port = await until(async () => {
      if (failed) throw new Error("Chrome unavailable");
      return (await readFile(join(dir, "DevToolsActivePort"), "utf8")).split(
        "\n",
      )[0];
    }, "Chrome startup");
    const page = await until(async () => {
      const pages = await (
        await fetch("http://127.0.0.1:" + port + "/json/list")
      ).json();
      return pages.find((p) => p.type === "page");
    }, "page target");
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await once(ws, "open");
    let seq = 0;
    const calls = new Map();
    ws.addEventListener("message", (event) => {
      const obj = JSON.parse(event.data);
      const cb = calls.get(obj.id);
      if (cb) {
        calls.delete(obj.id);
        cb(obj);
      }
    });
    const call = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++seq;
        const timer = setTimeout(() => {
          calls.delete(id);
          reject(new Error("Browser command timeout"));
        }, 5000);
        calls.set(id, (result) => {
          clearTimeout(timer);
          if (result.error) reject(new Error("Browser command failed"));
          else resolve(result.result);
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    evaluate = async (expression) => {
      const r = await call("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (r.exceptionDetails) throw new Error("Browser expression failed");
      return r.result.value;
    };
    await call("Page.navigate", { url: origin + "/auth" });
    await until(
      () =>
        evaluate(
          "location.origin === " +
            JSON.stringify(origin) +
            " && !!document.querySelector(\"form[action='/auth/login']\")",
        ),
      "AULENTIS login screen",
    );
    await evaluate(
      'document.querySelector("[name=tenant]").value=' +
        JSON.stringify(tenant) +
        ';setTimeout(()=>document.querySelector("form").requestSubmit(),0);true',
    );
    await until(
      () =>
        evaluate(
          "location.origin === " +
            JSON.stringify(new URL(issuer).origin) +
            ' && !!document.querySelector("#kc-form-login")',
        ),
      "provider login screen",
    );
    await evaluate(
      'document.querySelector("#username").value=' +
        JSON.stringify(username) +
        ';document.querySelector("#password").value=' +
        JSON.stringify(password) +
        ';setTimeout(()=>document.querySelector("#kc-form-login").requestSubmit(),0);true',
    );
    await until(
      () =>
        evaluate(
          "location.origin === " +
            JSON.stringify(origin) +
            ' && document.querySelector("h1")?.textContent === "Sesión activa"',
        ),
      "authenticated AULENTIS screen",
    );
    assert.equal(
      await evaluate(
        'fetch("/api/v1/me").then(async r=>r.ok&&(await r.json()).institutionId)',
      ),
      tenant,
    );
    assert.equal(
      await evaluate('document.cookie.includes("aul-session")'),
      false,
    );
    assert.equal(
      await evaluate('fetch("/api/v1/security-notices").then(r=>r.status)'),
      200,
    );
    await evaluate(
      "setTimeout(()=>document.querySelector(\"form[action='/auth/logout']\").requestSubmit(),0);true",
    );
    await until(async () => {
      const destination = await evaluate("location.origin");
      if (
        destination === new URL(issuer).origin &&
        (await evaluate('!!document.querySelector("#kc-logout")'))
      ) {
        await evaluate(
          'setTimeout(()=>document.querySelector("#kc-logout").click(),0);true',
        );
      }
      return (
        destination === origin &&
        (await evaluate(
          'document.querySelector("h1")?.textContent === "Acceso institucional"',
        ))
      );
    }, "logout and return");
    assert.equal(await evaluate('fetch("/api/v1/me").then(r=>r.status)'), 401);
  } catch (e) {
    if (evaluate) {
      try {
        console.log(
          "Browser state",
          await evaluate(
            '({origin:location.origin,pathname:location.pathname,ready:document.readyState,hasLogin:!!document.querySelector("#kc-form-login"),hasForm:!!document.querySelector("form")})',
          ),
        );
      } catch {}
    }
    throw e;
  } finally {
    ws?.close();
    if (chrome.pid && chrome.exitCode === null) {
      chrome.kill("SIGTERM");
      await Promise.race([once(chrome, "exit"), delay(2000)]);
      if (chrome.exitCode === null) chrome.kill("SIGKILL");
    }
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  }
}
