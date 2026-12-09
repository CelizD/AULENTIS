import assert from "node:assert/strict";
const web = process.env.SMOKE_WEB ?? "http://127.0.0.1:3000";
const api = process.env.SMOKE_API ?? "http://127.0.0.1:3001";
const response = await fetch(web, { signal: AbortSignal.timeout(10000) });
assert.equal(response.status, 200);
assert.match(await response.text(), /AULENTIS/i);
for (const path of ["/health/live", "/health/ready"]) {
  const response = await fetch(api + path, {
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "ok");
  assert.equal(body.requestId, response.headers.get("x-request-id"));
}
console.log("Web/API smoke passed");
