import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { decodeJwt } from "jose";
import { createHmac } from "node:crypto";
import { createApi } from "../index.mjs";
import { browserLogin } from "./browser-probe.mjs";
import { createProvider, securityHandler } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import { createSecurityStore } from "@aulentis/database/security/store.mjs";
const issuer = process.env.TEST_KEYCLOAK_ISSUER;
const origin = "http://127.0.0.1:39031",
  A = "00000000-0000-4000-8000-000000000001",
  subject = "00000000-0000-4000-8000-000000000099";
const password = "Synthetic-only-Password-2026!";
const newPassword = "Synthetic-only-Changed-2026!";
const recoverySubject = "00000000-0000-4000-8000-000000000098";
const formAction = (html, id) => {
  const form = html.match(
    new RegExp('<form[^>]+id="' + id + '"[^>]*>', "i"),
  )?.[0];
  assert.ok(form, "Expected provider form " + id);
  return form.match(/action="([^"]+)"/i)?.[1]?.replaceAll("&amp;", "&");
};
const totp = (raw = "JBSWY3DPEHPK3PXP") => {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac("sha1", Buffer.from(raw, "utf8")).update(buf).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1000000).padStart(
    6,
    "0",
  );
};
test("F03.06 genuine Keycloak: Code+PKCE, MFA, recovery and provider revocation", async (t) => {
  assert.ok(issuer);
  const admin = createPool(process.env.TEST_DATABASE_URL),
    pool = createPool(process.env.TEST_RUNTIME_URL);
  const settings = {
    issuer,
    origin,
    clientId: "aulentis-test",
    synthetic: true,
  };
  const provider = createProvider(settings);
  const originalVerify = provider.verifyLogout.bind(provider);
  provider.verifyLogout = async (token) => {
    try {
      const v = await originalVerify(token);
      console.log(
        "Verified backchannel subject present",
        Boolean(v.subject),
        "sid present",
        Boolean(v.sid),
      );
      return v;
    } catch (e) {
      try {
        const p = decodeJwt(token);
        console.log(
          "Logout JWT rejected; claim names:",
          Object.keys(p).sort().join(","),
          "issuer matches:",
          p.iss === issuer,
          "audience matches:",
          p.aud === "aulentis-test" ||
            (Array.isArray(p.aud) && p.aud.includes("aulentis-test")),
        );
      } catch {}
      throw e;
    }
  };
  const api = createApi({
    security: securityHandler(settings, createSecurityStore(pool), provider),
    logger: () => {},
  });
  api.on("request", (req, res) => {
    if (req.url === "/auth/login" && req.method === "POST")
      res.once("finish", () =>
        console.log(
          "Login form HTTP",
          res.statusCode,
          "origin matches",
          req.headers.origin === origin,
        ),
      );
    if (req.url === "/auth/backchannel-logout")
      res.once("finish", () =>
        console.log("Provider backchannel HTTP status", res.statusCode),
      );
  });
  api.listen(39031, "127.0.0.1");
  await once(api, "listening");
  const jar = new Map();
  const manual = (url, opts = {}) =>
    fetch(url, { redirect: "manual", ...opts });
  const visit = async (url, opts = {}) => {
    assert.equal(new URL(url).origin, new URL(issuer).origin);
    const r = await manual(url, {
      ...opts,
      headers: {
        ...opts.headers,
        cookie: [...jar].map(([k, v]) => k + "=" + v).join("; "),
      },
    });
    for (const c of r.headers.getSetCookie()) {
      const [k, ...v] = c.split(";")[0].split("=");
      jar.set(k, v.join("="));
    }
    return r;
  };
  const formPost = (url, data) =>
    visit(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(data),
    });
  const begin = async (mfa = false) => {
    jar.clear();
    const login = await manual(origin + "/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ tenant: A, mfa }),
    });
    assert.equal(login.status, 303);
    const attempt = login.headers
      .getSetCookie()
      .find((c) => c.startsWith("aul-attempt="))
      .split(";")[0];
    const page = await visit(login.headers.get("location"));
    assert.equal(page.status, 200);
    return { attempt, html: await page.text() };
  };
  const finish = async (r, attempt) => {
    assert.ok([302, 303].includes(r.status), "Keycloak login did not redirect");
    const callback = new URL(r.headers.get("location"));
    assert.equal(callback.origin, origin);
    assert.equal(callback.pathname, "/auth/callback");
    const response = await manual(callback, { headers: { cookie: attempt } });
    assert.equal(response.status, 303, "OIDC callback failed");
    return response.headers
      .getSetCookie()
      .find((c) => c.startsWith("aul-session="))
      .split(";")[0];
  };
  const me = async (cookie) =>
    manual(origin + "/api/v1/me", { headers: { cookie } });
  let lastOtp;
  const freshOtp = async () => {
    for (let i = 0; i < 35; i++) {
      const value = totp();
      if (value !== lastOtp) {
        lastOtp = value;
        return value;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error("Fresh TOTP window unavailable");
  };
  const login = async (pwd, mfa = false, username = "synthetic-user") => {
    const { attempt, html } = await begin(mfa);
    let response = await formPost(formAction(html, "kc-form-login"), {
      username,
      password: pwd,
      credentialId: "",
    });
    if (mfa) {
      assert.equal(response.status, 200);
      const otpHtml = await response.text();
      const selected =
        otpHtml.match(/name="selectedCredentialId"[^>]*value="([^"]+)"/)?.[1] ??
        "";
      response = await formPost(formAction(otpHtml, "kc-otp-login-form"), {
        otp: await freshOtp(),
        selectedCredentialId: selected,
      });
      if (response.status === 200) {
        const page = await response.text();
        throw new Error(
          "OTP did not complete; invalid challenge=" +
            page.includes("Invalid authenticator code") +
            ", OTP form=" +
            page.includes("kc-otp-login-form") +
            ", required action=" +
            page.includes("kc-totp-settings-form"),
        );
      }
    }
    return finish(response, attempt);
  };
  try {
    await admin.query(
      "INSERT INTO aulentis.memberships(institution_id,subject,role) VALUES($1,$2,'admin')",
      [A, subject],
    );
    await admin.query(
      "INSERT INTO aulentis.memberships(institution_id,subject,role) VALUES($1,$2,'requester')",
      [A, recoverySubject],
    );
    let session;
    await t.test(
      "Password-only denied privilege; real OTP step-up succeeds",
      async () => {
        const weak = await login(password);
        session = weak;
        assert.deepEqual(await (await me(weak)).json(), {
          institutionId: A,
          subject,
          role: "admin",
          mfa: false,
        });
        const invite = (cookie) =>
          manual(origin + "/api/v1/invitations", {
            method: "POST",
            headers: { "content-type": "application/json", origin, cookie },
            body: JSON.stringify({
              subject: "keycloak-probe",
              role: "requester",
            }),
          });
        assert.equal((await invite(weak)).status, 403);
        session = await login(password, true);
        const actor = await (await me(session)).json();
        assert.equal(actor.mfa, true);
        assert.equal((await invite(session)).status, 201);
      },
    );
    await t.test(
      "Actual IdP logout revokes local session through backchannel",
      async () => {
        assert.ok(session);
        assert.equal((await me(session)).status, 200);
        const kcOrigin = new URL(issuer).origin;
        const result = await fetch(
          kcOrigin + "/realms/master/protocol/openid-connect/token",
          {
            method: "POST",
            body: new URLSearchParams({
              grant_type: "password",
              client_id: "admin-cli",
              username: "synthetic-admin",
              password: "synthetic-admin-only",
            }),
          },
        );
        assert.equal(result.status, 200);
        const { access_token } = await result.json();
        const logout = await fetch(
          kcOrigin + "/admin/realms/aulentis-test/users/" + subject + "/logout",
          {
            method: "POST",
            headers: { authorization: "Bearer " + access_token },
          },
        );
        assert.equal(logout.status, 204);
        for (let i = 0; i < 20; i++) {
          if ((await me(session)).status === 401) return;
          await new Promise((r) => setTimeout(r, 250));
        }
        assert.fail("Provider logout did not revoke session");
      },
    );
    await t.test(
      "Lost OTP: provision recovery codes after OTP and consume once",
      async () => {
        const kcOrigin = new URL(issuer).origin;
        const token = await fetch(
          kcOrigin + "/realms/master/protocol/openid-connect/token",
          {
            method: "POST",
            body: new URLSearchParams({
              grant_type: "password",
              client_id: "admin-cli",
              username: "synthetic-admin",
              password: "synthetic-admin-only",
            }),
          },
        );
        assert.equal(token.status, 200);
        const { access_token } = await token.json();
        const actionUrl =
          kcOrigin +
          "/admin/realms/aulentis-test/authentication/required-actions/CONFIGURE_RECOVERY_AUTHN_CODES";
        const action = await fetch(actionUrl, {
          headers: { authorization: "Bearer " + access_token },
        });
        assert.equal(action.status, 200, "Recovery required action exists");
        const definition = await action.json();
        if (!definition.enabled) {
          const enabled = await fetch(actionUrl, {
            method: "PUT",
            headers: {
              authorization: "Bearer " + access_token,
              "content-type": "application/json",
            },
            body: JSON.stringify({ ...definition, enabled: true }),
          });
          assert.equal(enabled.status, 204);
        }
        const updated = await fetch(
          kcOrigin + "/admin/realms/aulentis-test/users/" + subject,
          {
            method: "PUT",
            headers: {
              authorization: "Bearer " + access_token,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              requiredActions: ["CONFIGURE_RECOVERY_AUTHN_CODES"],
            }),
          },
        );
        assert.equal(updated.status, 204);
        const initial = await begin(true);
        let response = await formPost(
          formAction(initial.html, "kc-form-login"),
          { username: "synthetic-user", password, credentialId: "" },
        );
        assert.equal(response.status, 200);
        const otpHtml = await response.text();
        response = await formPost(formAction(otpHtml, "kc-otp-login-form"), {
          otp: await freshOtp(),
          selectedCredentialId:
            otpHtml.match(
              /name="selectedCredentialId"[^>]*value="([^"]+)"/,
            )?.[1] ?? "",
        });
        for (let i = 0; i < 5 && [302, 303].includes(response.status); i++) {
          const next = new URL(response.headers.get("location"), issuer);
          console.log(
            "Recovery enrollment redirect",
            next.origin === new URL(issuer).origin ? "provider" : "application",
            next.pathname,
          );
          if (next.origin !== new URL(issuer).origin) break;
          response = await visit(next.href);
        }
        assert.equal(response.status, 200);
        const setup = await response.text();
        const field = (name) =>
          setup
            .match(new RegExp('name="' + name + '"[^>]*value="([^"]+)"'))?.[1]
            ?.replaceAll("&amp;", "&");
        const codes = Array.from(
          setup.matchAll(
            /<li>\s*(?:<span>\d+:<\/span>\s*)?([A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]+)\s*<\/li>/g,
          ),
          (m) => m[1],
        );
        if (codes.length !== 12)
          console.log(
            "Recovery setup form IDs",
            Array.from(setup.matchAll(/id="([A-Za-z0-9_-]+)"/g), (m) => m[1])
              .filter((id) => id.startsWith("kc-"))
              .join(","),
          );
        assert.equal(codes.length, 12, "Expected 12 recovery codes");
        const generatedRecoveryAuthnCodes = field(
            "generatedRecoveryAuthnCodes",
          ),
          generatedAt = field("generatedAt");
        assert.ok(generatedRecoveryAuthnCodes && generatedAt);
        response = await formPost(
          formAction(setup, "kc-recovery-codes-settings-form"),
          {
            generatedRecoveryAuthnCodes,
            generatedAt,
            userLabel: "Synthetic recovery",
            logoutSessions: "on",
          },
        );
        const enrolled = await finish(response, initial.attempt);
        assert.equal((await (await me(enrolled)).json()).mfa, true);
        const attemptRecovery = async (code) => {
          const attempt = await begin(true);
          let page = await formPost(formAction(attempt.html, "kc-form-login"), {
            username: "synthetic-user",
            password,
            credentialId: "",
          });
          assert.equal(page.status, 200);
          let html = await page.text();
          if (!html.includes('id="kc-recovery-code-login-form"')) {
            page = await formPost(
              formAction(html, "kc-select-try-another-way-form"),
              { tryAnotherWay: "on" },
            );
            assert.equal(page.status, 200);
            html = await page.text();
            const selection =
              Array.from(
                html.matchAll(
                  /<button[^>]*name="authenticationExecution"[^>]*value="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g,
                ),
              ).find((m) => /Recovery Authentication Code/i.test(m[2]))?.[1] ??
              Array.from(html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g))
                .find((m) => /Recovery Authentication Code/i.test(m[1]))?.[1]
                .match(
                  /name="authenticationExecution"[^>]*value="([^"]+)"/,
                )?.[1];
            assert.ok(selection, "Recovery option unavailable");
            page = await formPost(
              formAction(html, "kc-select-credential-form"),
              { authenticationExecution: selection },
            );
            assert.equal(page.status, 200);
            html = await page.text();
          }
          page = await formPost(
            formAction(html, "kc-recovery-code-login-form"),
            { recoveryCodeInput: code },
          );
          return { page, attempt };
        };
        const first = await attemptRecovery(codes[0]);
        const recovered = await finish(first.page, first.attempt.attempt);
        assert.equal((await (await me(recovered)).json()).mfa, true);
        const replay = await attemptRecovery(codes[0]);
        assert.equal(
          replay.page.status,
          200,
          "Recovery code replay must not redirect",
        );
        assert.ok(
          (await replay.page.text()).includes("kc-recovery-code-login-form"),
        );
        const next = await attemptRecovery(codes[1]);
        assert.equal(
          (
            await (
              await me(await finish(next.page, next.attempt.attempt))
            ).json()
          ).mfa,
          true,
        );
      },
    );
    await t.test("Real password reset via isolated SMTP inbox", async () => {
      const { html } = await begin();
      const link = html
        .match(/href="([^"]*login-actions\/reset-credentials[^"]*)"/i)?.[1]
        ?.replaceAll("&amp;", "&");
      assert.ok(link, "Forgot password link absent");
      const page = await visit(new URL(link, issuer).href);
      assert.equal(page.status, 200);
      const reset = await formPost(
        formAction(await page.text(), "kc-reset-password-form"),
        { username: "recovery-user" },
      );
      assert.equal(reset.status, 200);
      let messages = [];
      for (let i = 0; i < 30; i++) {
        const inbox = await fetch("http://127.0.0.1:39033/api/v1/messages");
        if (inbox.ok) {
          messages = ((await inbox.json()).messages ?? []).filter(
            (message) => message.Subject === "Reset password",
          );
          if (messages.length) break;
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      assert.ok(messages.length, "No recovery message arrived");
      const mail = await (
        await fetch("http://127.0.0.1:39033/api/v1/message/" + messages[0].ID)
      ).json();
      const action =
        mail.HTML?.match(
          /href="([^"]*login-actions\/action-token[^"]*)"/i,
        )?.[1]?.replaceAll("&amp;", "&") ??
        mail.Text?.match(/http[^\s]+login-actions\/action-token[^\s]+/)?.[0];
      assert.ok(action, "Reset action link missing");
      let change = await visit(action);
      for (let i = 0; i < 5 && [302, 303].includes(change.status); i++) {
        const next = new URL(change.headers.get("location"), issuer);
        assert.equal(next.origin, new URL(issuer).origin);
        change = await visit(next.href);
      }
      assert.equal(change.status, 200);
      let changeHtml = await change.text();
      if (!changeHtml.includes('id="kc-passwd-update-form"')) {
        const confirm =
          changeHtml.match(
            /<a[^>]+href="([^"]+)"[^>]*>[^<]*(?:Click here to proceed|Continue)[^<]*<\/a>/i,
          )?.[1] ??
          changeHtml.match(
            /<a[^>]*id="kc-action-confirm"[^>]*href="([^"]+)"/i,
          )?.[1] ??
          changeHtml.match(
            /href="([^"]*login-actions\/(?:action-token|required-action)[^"]*)"/i,
          )?.[1];
        if (confirm) {
          change = await visit(
            new URL(confirm.replaceAll("&amp;", "&"), issuer).href,
          );
          for (let i = 0; i < 5 && [302, 303].includes(change.status); i++)
            change = await visit(
              new URL(change.headers.get("location"), issuer).href,
            );
          changeHtml = await change.text();
        }
      }
      if (!changeHtml.includes('id="kc-passwd-update-form"'))
        console.log(
          "Reset page element IDs",
          Array.from(changeHtml.matchAll(/id="([A-Za-z0-9_-]+)"/g), (m) => m[1])
            .filter((id) => id.startsWith("kc-"))
            .join(","),
        );
      const updated = await formPost(
        formAction(changeHtml, "kc-passwd-update-form"),
        { "password-new": newPassword, "password-confirm": newPassword },
      );
      assert.ok([200, 302, 303].includes(updated.status));
      const newSession = await login(newPassword, false, "recovery-user");
      assert.equal((await me(newSession)).status, 200);
      let notice = false;
      for (let i = 0; i < 30; i++) {
        const inbox = await fetch("http://127.0.0.1:39033/api/v1/messages");
        if (inbox.ok) {
          const list = (await inbox.json()).messages ?? [];
          notice = list.some(
            (m) =>
              ["Update password", "Update credential"].includes(m.Subject) &&
              m.To?.some((to) => to.Address === "recovery@example.invalid"),
          );
          if (notice) break;
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      assert.ok(notice, "Password update security notification not delivered");
    });
    await t.test(
      "Real browser login, HttpOnly session, notices and logout",
      async () => {
        await browserLogin({
          origin,
          issuer,
          tenant: A,
          username: "recovery-user",
          password: newPassword,
        });
      },
    );
  } finally {
    await new Promise((resolve) => api.close(resolve));
    await pool.end();
    await admin.end();
  }
});
