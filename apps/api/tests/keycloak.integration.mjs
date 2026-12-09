import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApi } from "../index.mjs";
import { securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import { createSecurityStore } from "@aulentis/database/security/store.mjs";
const issuer = process.env.TEST_KEYCLOAK_ISSUER;
const origin = "http://127.0.0.1:39031";
const A = "00000000-0000-4000-8000-000000000001";
const subject = "00000000-0000-4000-8000-000000000099";
test("F03.06 genuine Keycloak Authorization Code + PKCE -> API -> PostgreSQL", async () => {
  assert.ok(issuer);
  const admin = createPool(process.env.TEST_DATABASE_URL);
  const pool = createPool(process.env.TEST_RUNTIME_URL);
  const api = createApi({
    security: securityHandler(
      { issuer, origin, clientId: "aulentis-test", synthetic: true },
      createSecurityStore(pool),
    ),
    logger: () => {},
  });
  api.listen(39031, "127.0.0.1");
  await once(api, "listening");
  try {
    await admin.query(
      "INSERT INTO aulentis.memberships(institution_id,subject,role) VALUES($1,$2,'admin')",
      [A, subject],
    );
    const fetchManual = (url, opts = {}) =>
      fetch(url, { redirect: "manual", ...opts });
    const login = await fetchManual(origin + "/auth/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin },
      body: new URLSearchParams({ tenant: A }),
    });
    assert.equal(login.status, 303);
    const attempt = login.headers
      .getSetCookie()
      .find((c) => c.startsWith("aul-attempt="))
      .split(";")[0];
    const provider = await fetchManual(login.headers.get("location"));
    assert.equal(provider.status, 200);
    const html = await provider.text();
    const form = html.match(/<form[^>]+id="kc-form-login"[^>]*>/i)?.[0];
    assert.ok(form, "Expected Keycloak login form");
    const action = form
      .match(/action="([^"]+)"/i)?.[1]
      ?.replaceAll("&amp;", "&");
    assert.ok(action && new URL(action).origin === new URL(issuer).origin);
    const cookies = provider.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const submitted = await fetchManual(action, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: cookies,
      },
      body: new URLSearchParams({
        username: "synthetic-user",
        password: "Synthetic-only-Password-2026!",
        credentialId: "",
      }),
    });
    assert.ok(
      [302, 303].includes(submitted.status),
      "Keycloak login did not redirect",
    );
    const callback = new URL(submitted.headers.get("location"));
    assert.equal(callback.origin, origin);
    assert.equal(callback.pathname, "/auth/callback");
    const response = await fetchManual(callback, {
      headers: { cookie: attempt },
    });
    assert.equal(response.status, 303, "OIDC callback failed");
    const session = response.headers
      .getSetCookie()
      .find((c) => c.startsWith("aul-session="))
      .split(";")[0];
    const me = await fetchManual(origin + "/api/v1/me", {
      headers: { cookie: session },
    });
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), {
      institutionId: A,
      subject,
      role: "admin",
      mfa: false,
    });
    const forbidden = await fetchManual(origin + "/api/v1/invitations", {
      method: "POST",
      headers: { "content-type": "application/json", origin, cookie: session },
      body: JSON.stringify({ subject: "new", role: "requester" }),
    });
    assert.equal(forbidden.status, 403);
    const logout = await fetchManual(origin + "/auth/logout", {
      method: "POST",
      headers: { origin, cookie: session },
    });
    assert.equal(logout.status, 303);
    assert.equal(
      new URL(logout.headers.get("location")).origin,
      new URL(issuer).origin,
    );
    assert.equal(
      (
        await fetchManual(origin + "/api/v1/me", {
          headers: { cookie: session },
        })
      ).status,
      401,
    );
  } finally {
    await new Promise((resolve) => api.close(resolve));
    await pool.end();
    await admin.end();
  }
});
