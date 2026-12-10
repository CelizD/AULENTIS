import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { createOnboardingConsole } from "../scripts/onboarding-console.mjs";

test("F04.01 operator UI requires credentials and exact origin; never renders submitted secrets", async () => {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const origin = "http://127.0.0.1:" + port;
  const password = "synthetic-only-console-password-000000";
  const authorization =
    "Basic " + Buffer.from("operator:" + password).toString("base64");
  let called = 0;
  const server = createOnboardingConsole({
    password,
    origin,
    provision: async (input) => {
      called++;
      assert.equal(input.name, "<script>alert(1)</script>");
      return {
        institution_id: "00000000-0000-4000-8000-000000000001",
        campus_id: "00000000-0000-4000-8000-000000000002",
      };
    },
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  try {
    assert.equal((await fetch(origin)).status, 401);
    const page = await fetch(origin, { headers: { authorization } });
    assert.equal(page.status, 200);
    assert.match(await page.text(), /name="invitation" type="password"/);
    const body = new URLSearchParams({
      requestId: "x",
      slug: "x",
      name: "<script>alert(1)</script>",
      campus: "x",
      subject: "x",
      invitation: "private-fixture",
      locale: "es-MX",
      timezone: "UTC",
      currency: "MXN",
    });
    const post = (requestOrigin) =>
      fetch(origin, {
        method: "POST",
        body,
        headers: { authorization, origin: requestOrigin },
      });
    assert.equal((await post("http://evil.invalid")).status, 403);
    assert.equal(called, 0);
    const result = await post(origin);
    assert.equal(result.status, 200);
    const html = await result.text();
    assert.match(html, /00000000-0000-4000-8000-000000000001/);
    assert.doesNotMatch(html, /<script>|private-fixture/);
    assert.equal(called, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
