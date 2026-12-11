import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { createApi } from "../index.mjs";
import { createProvider, securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import {
  createSecurityStore,
  hash,
  scopeAllows,
} from "@aulentis/database/security/store.mjs";
import { migrate } from "@aulentis/database/migrate.mjs";
const admin = createPool(process.env.TEST_DATABASE_URL);
const pool = createPool(process.env.TEST_RUNTIME_URL);
const store = createSecurityStore(pool);
const A = "00000000-0000-4000-8000-000000000001",
  B = "00000000-0000-4000-8000-000000000002";
const campusA = "00000000-0000-4000-8000-000000000011",
  campusB = "00000000-0000-4000-8000-000000000021";
const listen = async (s) => {
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  return "http://127.0.0.1:" + s.address().port;
};
const close = (s) => new Promise((resolve) => s.close(resolve));
const ident = (subject, mfa = true, sid = "synthetic-provider-session") => ({
  subject,
  mfa,
  sid,
});
const code = (status) => (e) => e.status === status;
test("F03 integrated DB, signed OIDC and HTTP", async (t) => {
  assert.equal(
    (await migrate(process.env.TEST_DATABASE_URL, { through: 12 })).length,
    8,
  );
  assert.deepEqual(
    await migrate(process.env.TEST_DATABASE_URL, { through: 12 }),
    [],
  );
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = {
    ...(await exportJWK(publicKey)),
    kid: "key1",
    alg: "RS256",
    use: "sig",
  };
  let issuer,
    nonce,
    subject = "admin-synthetic-a",
    acr = "2",
    mode = "valid",
    expectedChallenge;
  const sign = async (claims, options = {}) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "key1" })
      .setIssuer(options.issuer ?? issuer)
      .setAudience(options.audience ?? "aulentis-test")
      .setIssuedAt()
      .setExpirationTime(options.exp ?? "5m")
      .sign(options.key ?? privateKey);
  const oidc = createServer(async (req, res) => {
    if (req.url.endsWith("/certs")) {
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    if (req.url.endsWith("/token")) {
      let raw = "";
      for await (const c of req) raw += c;
      const data = new URLSearchParams(raw);
      const { createHash } = await import("node:crypto");
      if (
        createHash("sha256")
          .update(data.get("code_verifier") ?? "")
          .digest("base64url") !== expectedChallenge ||
        data.get("code") !== "synthetic-code"
      ) {
        res.writeHead(400);
        res.end();
        return;
      }
      const options =
        mode === "expired"
          ? { exp: Math.floor(Date.now() / 1000) - 60 }
          : mode === "audience"
            ? { audience: "other" }
            : mode === "issuer"
              ? { issuer: "https://wrong.invalid" }
              : mode === "signature"
                ? { key: (await generateKeyPair("RS256")).privateKey }
                : {};
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          id_token: await sign(
            {
              sub: subject,
              sid: "synthetic-provider-session",
              nonce: mode === "nonce" ? "wrong" : nonce,
              acr,
            },
            options,
          ),
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  issuer = (await listen(oidc)) + "/realms/synthetic";
  const originServer = createServer();
  const origin = await listen(originServer);
  await close(originServer);
  const settings = {
    issuer,
    origin,
    clientId: "aulentis-test",
    synthetic: true,
  };
  const logs = [];
  const api = createApi({
    security: securityHandler(settings, store),
    logger: (s) => logs.push(s),
  });
  api.listen(Number(new URL(origin).port), "127.0.0.1");
  await once(api, "listening");
  const request = (path, options = {}) =>
    fetch(origin + path, { redirect: "manual", ...options });
  const post = (path, data, cookie = "", originHeader = origin) =>
    request(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: originHeader,
        cookie,
      },
      body: JSON.stringify(data),
    });
  const cookie = (r, name) =>
    r.headers
      .getSetCookie()
      .find((c) => c.startsWith(name + "="))
      ?.split(";")[0] ?? "";
  const begin = async (tenant = A, invitation) => {
    const r = await post("/auth/login", { tenant, invitation });
    assert.equal(r.status, 303);
    const u = new URL(r.headers.get("location"));
    nonce = u.searchParams.get("nonce");
    expectedChallenge = u.searchParams.get("code_challenge");
    assert.equal(u.searchParams.get("code_challenge_method"), "S256");
    assert.equal(u.searchParams.get("redirect_uri"), origin + "/auth/callback");
    return {
      state: u.searchParams.get("state"),
      cookie: cookie(r, "aul-attempt"),
    };
  };
  const callback = (attempt, state = attempt.state) =>
    request("/auth/callback?code=synthetic-code&state=" + state, {
      headers: { cookie: attempt.cookie },
    });
  const login = async (tenant = A, invitation) => {
    const r = await callback(await begin(tenant, invitation));
    assert.equal(r.status, 303);
    return cookie(r, "aul-session");
  };
  try {
    await t.test(
      "F03.01 invalid signature, issuer, exp, audience, nonce, state and CSRF",
      async () => {
        assert.equal(
          (
            await post(
              "/auth/login",
              { tenant: A },
              "",
              "https://wrong.invalid",
            )
          ).status,
          403,
        );
        assert.equal((await callback(await begin(), "forged")).status, 401);
        for (const variant of [
          "expired",
          "audience",
          "issuer",
          "signature",
          "nonce",
        ]) {
          mode = variant;
          assert.equal((await callback(await begin())).status, 401);
        }
        mode = "valid";
        const attempt = await begin();
        assert.equal((await callback(attempt)).status, 303);
        assert.equal((await callback(attempt)).status, 401);
        assert.throws(() =>
          createProvider({ ...settings, origin: "http://evil.invalid" }),
        );
      },
    );
    let adminCookie;
    await t.test(
      "F03.02 role and scoped read, cross-tenant IDs opaque",
      async () => {
        adminCookie = await login();
        assert.equal(
          (
            await request("/api/v1/me", {
              headers: { cookie: adminCookie, "x-institution-id": B },
            })
          ).status,
          200,
        );
        assert.equal(
          (
            await request("/api/v1/campuses/" + campusA, {
              headers: { cookie: adminCookie },
            })
          ).status,
          200,
        );
        assert.equal(
          (
            await request("/api/v1/campuses/" + campusB, {
              headers: { cookie: adminCookie },
            })
          ).status,
          404,
        );
        subject = "requester-synthetic-a";
        const user = await login();
        assert.equal(
          (await request("/api/v1/memberships", { headers: { cookie: user } }))
            .status,
          403,
        );
        assert.equal(
          (
            await request("/api/v1/campuses/" + campusA, {
              headers: { cookie: user },
            })
          ).status,
          404,
        );
        await admin.query(
          "INSERT INTO aulentis.scope_grants(institution_id,subject,campus_id) VALUES($1,$2,$3)",
          [A, subject, campusA],
        );
        assert.equal(
          (
            await request("/api/v1/campuses/" + campusA, {
              headers: { cookie: user },
            })
          ).status,
          200,
        );
        assert.equal(
          scopeAllows(
            { institutionId: A, role: "admin" },
            { institutionId: A, campusId: campusA, field: "secret" },
            [],
          ),
          false,
        );
      },
    );
    await t.test(
      "F03.03 MFA, suspension, global provider revocation and expiry",
      async () => {
        subject = "admin-synthetic-a";
        acr = "1";
        const weak = await login();
        assert.equal(
          (
            await post(
              "/api/v1/invitations",
              { subject: "new", role: "requester" },
              weak,
            )
          ).status,
          403,
        );
        acr = "2";
        const user = await store.login(A, ident("reviewer-synthetic-a"));
        assert.equal(
          (
            await post(
              "/api/v1/memberships/suspend",
              { subject: "reviewer-synthetic-a" },
              adminCookie,
            )
          ).status,
          200,
        );
        await assert.rejects(store.me(user), code(401));
        const sessionA = await store.login(
          A,
          ident("admin-synthetic-a", true, "shared-sid"),
        );
        const sessionB = await store.login(
          B,
          ident("admin-synthetic-b", true, "shared-sid"),
        );
        const logoutToken = await sign({
          sid: "shared-sid",
          jti: "unique-test",
          events: { "http://schemas.openid.net/event/backchannel-logout": {} },
        });
        const r = await post(
          "/auth/backchannel-logout",
          { logout_token: logoutToken },
          "",
          "https://provider.invalid",
        );
        assert.equal(r.status, 200);
        await assert.rejects(store.me(sessionA), code(401));
        await assert.rejects(store.me(sessionB), code(401));
        const one = await store.login(
          A,
          ident("admin-synthetic-a", true, "single-sid"),
        );
        const other = await store.login(
          A,
          ident("admin-synthetic-a", true, "other-sid"),
        );
        const scopedToken = await sign({
          sid: "single-sid",
          sub: "admin-synthetic-a",
          jti: "scope-test",
          events: { "http://schemas.openid.net/event/backchannel-logout": {} },
        });
        assert.equal(
          (
            await post("/auth/backchannel-logout", {
              logout_token: scopedToken,
            })
          ).status,
          200,
        );
        await assert.rejects(store.me(one), code(401));
        assert.equal((await store.me(other)).subject, "admin-synthetic-a");
        const invalid = await sign({
          sid: "other-sid",
          jti: "bad-event",
          events: {
            "http://schemas.openid.net/event/backchannel-logout": "invalid",
          },
        });
        assert.equal(
          (await post("/auth/backchannel-logout", { logout_token: invalid }))
            .status,
          401,
        );
        assert.equal((await store.me(other)).subject, "admin-synthetic-a");
        const later = await store.login(
          A,
          ident("admin-synthetic-a", true, "shared-sid"),
        );
        assert.equal(
          (
            await post("/auth/backchannel-logout", {
              logout_token: logoutToken,
            })
          ).status,
          200,
        );
        assert.equal((await store.me(later)).subject, "admin-synthetic-a");
        await assert.rejects(
          pool.query("SELECT * FROM aulentis.logout_receipts"),
          (e) => e.code === "42501",
        );
        const expired = await store.login(
          A,
          ident("admin-synthetic-a", true, "expired-sid"),
        );
        await admin.query(
          "UPDATE aulentis.sessions SET expires_at=now()-interval '1 second',created_at=now()-interval '10 minutes' WHERE institution_id=$1 AND token_hash=$2",
          [A, hash(expired.split(".")[1])],
        );
        await assert.rejects(store.me(expired), code(401));
      },
    );
    await t.test(
      "F03.04 invitation one-use and expiry, generic recovery",
      async () => {
        const invitation = await post(
          "/api/v1/invitations",
          { subject: "new-subject", role: "requester" },
          adminCookie,
        );
        assert.equal(invitation.status, 201);
        const { token } = await invitation.json();
        await assert.rejects(
          store.login(B, ident("new-subject"), token),
          code(403),
        );
        const results = await Promise.allSettled([
          store.login(A, ident("new-subject"), token),
          store.login(A, ident("new-subject"), token),
        ]);
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
        const accepted = results.find((r) => r.status === "fulfilled").value;
        assert.equal(
          (await store.notices(accepted))[0].action,
          "invitation.accepted",
        );
        assert.deepEqual(await store.notices(adminCookie.split("=")[1]), []);
        const secondStore = createSecurityStore(pool);
        const rateKey = hash("multi-instance-test");
        const hits = await Promise.all(
          Array.from({ length: 65 }, (_, i) =>
            (i % 2 ? store : secondStore).consumeRate(rateKey),
          ),
        );
        assert.equal(hits.filter(Boolean).length, 60);
        await assert.rejects(
          pool.query("SELECT * FROM aulentis.security_rate_windows"),
          (e) => e.code === "42501",
        );
        await assert.rejects(
          store.login(A, ident("new-subject"), token),
          code(403),
        );
        const expired = await store.invite(
          adminCookie.split("=")[1],
          "expired-subject",
          "requester",
        );
        await admin.query(
          "UPDATE aulentis.invitations SET expires_at=now()-interval '1 second' WHERE institution_id=$1 AND token_hash=$2",
          [A, hash(expired.token)],
        );
        await assert.rejects(
          store.login(A, ident("expired-subject"), expired.token),
          code(403),
        );
        const one = await post("/auth/recovery", { account: "known" }),
          two = await post("/auth/recovery", { account: "unknown" });
        assert.equal(one.status, 202);
        assert.deepEqual(await one.json(), await two.json());
      },
    );
    await t.test(
      "F03.05 no secrets in logs, secure headers and payload/rate bounds",
      async () => {
        const response = await post("/auth/login", {
          tenant: "secret-password",
          extra: "x".repeat(5000),
        });
        assert.equal(response.status, 413);
        assert.match(
          response.headers.get("content-security-policy"),
          /frame-ancestors 'none'/,
        );
        assert.ok(!logs.join("").includes("secret-password"));
        assert.ok(!logs.join("").includes(adminCookie));
        const evil = await request(
          "/api/v1/campuses/" + encodeURIComponent("' OR 1=1 --"),
          { headers: { cookie: adminCookie } },
        );
        assert.equal(evil.status, 404);
        const cors = await request("/api/v1/me", {
          headers: { origin: "https://evil.invalid", cookie: adminCookie },
        });
        assert.equal(cors.headers.get("access-control-allow-origin"), null);
        const upload = await request("/api/v1/files", {
          method: "POST",
          headers: {
            origin,
            cookie: adminCookie,
            "content-type": "application/octet-stream",
          },
          body: "synthetic-file",
        });
        assert.equal(upload.status, 404);
        const malicious = await request(
          "/auth?x=" + encodeURIComponent("<script>synthetic-xss</script>"),
        );
        assert.ok(!(await malicious.text()).includes("synthetic-xss"));
        let last;
        for (let i = 0; i < 65; i++) last = await request("/auth");
        assert.equal(last.status, 429);
        const audit = await admin.query(
          "SELECT action FROM aulentis.security_events",
        );
        assert.ok(audit.rows.some((r) => r.action === "denied"));
        assert.ok(audit.rows.some((r) => r.action === "membership.suspended"));
        await assert.rejects(
          pool.query("DELETE FROM aulentis.security_events"),
          (e) => e.code === "42501",
        );
      },
    );
  } finally {
    await close(api);
    await close(oidc);
    await pool.end();
    await admin.end();
  }
});
