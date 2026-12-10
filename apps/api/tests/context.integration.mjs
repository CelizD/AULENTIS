import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApi } from "../index.mjs";
import { securityHandler, createProvider } from "../security.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import {
  createSecurityStore,
  hash,
} from "@aulentis/database/security/store.mjs";

const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const campusA = "00000000-0000-4000-8000-000000000011";
const campusB = "00000000-0000-4000-8000-000000000021";

test("AT-F04.05 selected context, stale forms, authorization and switching tenants", async () => {
  const pool = createPool(process.env.TEST_RUNTIME_URL);
  const db = createPool(process.env.TEST_DATABASE_URL);
  const store = createSecurityStore(pool);
  let handler;
  const server = createApi({
    security: (...args) => handler(...args),
    logger: () => {},
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const settings = {
    issuer: "http://127.0.0.1:39032/realms/aulentis-test",
    origin,
    clientId: "aulentis-test",
    synthetic: true,
  };
  const subject = "context-fixture-" + randomUUID();
  const identity = { subject, mfa: true, sid: randomUUID() };
  let verified = identity;
  const provider = {
    ...createProvider(settings),
    exchange: async () => verified,
  };
  handler = securityHandler(settings, store, provider);
  const http = (path, session, input, form = false, extraCookie = "") =>
    fetch(origin + path, {
      redirect: "manual",
      method: input ? "POST" : "GET",
      headers: {
        cookie: "aul-session=" + session + extraCookie,
        ...(input
          ? {
              origin,
              "content-type": form
                ? "application/x-www-form-urlencoded"
                : "application/json",
            }
          : {}),
      },
      body: input
        ? form
          ? new URLSearchParams(input)
          : JSON.stringify(input)
        : undefined,
    });
  const path = "/api/v1/context";
  const begin = async (session, tenant) => {
    const r = await http(
      "/auth/context/switch",
      session,
      { tenant, mfa: "true", context_binding: hash(session) },
      true,
    );
    assert.equal(r.status, 303);
    return {
      state: new URL(r.headers.get("location")).searchParams.get("state"),
      cookie: r.headers
        .getSetCookie()
        .find((c) => c.startsWith("aul-attempt="))
        .split(";")[0],
    };
  };
  const callback = (session, attempt) =>
    http(
      "/auth/callback?code=synthetic-code&state=" + attempt.state,
      session,
      undefined,
      false,
      "; " + attempt.cookie,
    );
  try {
    await db.query(
      "INSERT INTO aulentis.memberships(institution_id,subject,role) VALUES($1,$3,'admin'),($2,$3,'admin')",
      [A, B, subject],
    );
    const admin = await store.login(A, identity);
    const weak = await store.login(A, {
      ...identity,
      mfa: false,
      sid: randomUUID(),
    });
    const auditor = await store.login(A, {
      subject: "auditor-synthetic-a",
      mfa: true,
      sid: randomUUID(),
    });
    const current = await (await http(path, admin)).json();
    assert.equal(current.institution.id, A);
    assert.ok(current.campuses.some((c) => c.id === campusA));
    assert.ok(!current.campuses.some((c) => c.id === campusB));
    assert.equal((await http(path, admin, { campus_id: campusB })).status, 404);
    assert.equal(
      (await http(path, admin, { campus_id: campusA, institution_id: B }))
        .status,
      400,
    );
    assert.equal((await http(path, admin, { campus_id: campusA })).status, 200);
    assert.equal((await (await http(path, admin)).json()).campus_id, campusA);
    assert.equal((await (await http(path, weak)).json()).campus_id, null);
    const restrictedSubject = "restricted-" + randomUUID();
    await db.query(
      "INSERT INTO aulentis.memberships(institution_id,subject,role) VALUES($1,$2,'reviewer')",
      [A, restrictedSubject],
    );
    const restrictedIdentity = {
      subject: restrictedSubject,
      mfa: true,
      sid: randomUUID(),
    };
    const restricted = await store.login(A, restrictedIdentity);
    assert.deepEqual(
      (await (await http(path, restricted)).json()).campuses,
      [],
    );
    assert.equal(
      (await http(path, restricted, { campus_id: campusA })).status,
      404,
    );
    await store.manageMembership(admin, {
      subject: restrictedSubject,
      action: "grant",
      revision: 1,
      campus_id: campusA,
    });
    assert.equal((await http(path, restricted)).status, 401);
    const granted = await store.login(A, restrictedIdentity);
    assert.equal(
      (await http(path, granted, { campus_id: campusA })).status,
      200,
    );
    await store.manageMembership(admin, {
      subject: restrictedSubject,
      action: "revoke",
      revision: 2,
      campus_id: campusA,
    });
    assert.equal((await http(path, granted)).status, 401);
    const allowed = await (await http(path, auditor)).json();
    assert.ok(!allowed.campuses.some((c) => c.id === campusB));
    const dashboard = await http("/auth/context", admin);
    assert.equal(dashboard.headers.get("cache-control"), "no-store");
    const dashboardHtml = await dashboard.text();
    assert.match(dashboardHtml, /Membresías y ámbitos|Memberships and scopes/g);
    assert.match(
      dashboardHtml,
      /aria-label="(?:Navegación institucional|Institutional navigation)"/,
    );
    assert.match(
      dashboardHtml,
      /aria-label="(?:Ruta de navegación|Breadcrumb)"/,
    );
    assert.match(dashboardHtml, /id="institution-main"/);
    assert.match(
      dashboard.headers.get("content-security-policy"),
      /style-src 'sha256-[^']+'/,
    );
    const navQuery = dashboardHtml.includes("Memberships and scopes")
      ? "membership"
      : "membresias";
    const search = await (
      await http("/auth/context?navq=" + navQuery, admin)
    ).text();
    assert.match(search, /Membresías y ámbitos|Memberships and scopes/g);
    assert.doesNotMatch(search, /href="\/auth\/organization"/);
    const deniedSearch = await (
      await http("/auth/context?navq=" + navQuery, auditor)
    ).text();
    assert.match(deniedSearch, /Sin módulos coincidentes|No matching modules/);
    assert.doesNotMatch(deniedSearch, /href="\/auth\/memberships"/);
    assert.doesNotMatch(
      await (await http("/auth/context", auditor)).text(),
      /Membresías y ámbitos|Memberships and scopes/g,
    );
    assert.equal((await http("/auth/organization", auditor)).status, 403);
    assert.doesNotMatch(
      await (await http("/auth/organization", weak)).text(),
      /Administrar estructura|Manage organization/,
    );
    const page = await (await http("/auth/organization", admin)).text();
    assert.match(page, /Administrar estructura|Manage organization/);
    const english = dashboardHtml.includes("Institutional dashboard");
    assert.match(page, english ? /<html lang="en-US">/ : /<html lang="es-MX">/);
    assert.match(
      page,
      english ? /Manage organization/ : /Administrar estructura/,
    );
    const membershipPage = await (
      await http("/auth/memberships", admin)
    ).text();
    assert.match(membershipPage, english ? /Invite member/ : /Invitar miembro/);
    assert.match(membershipPage, /<option value="reviewer">reviewer<\/option>/);
    assert.match(
      dashboardHtml,
      english ? /Select campus/ : /Seleccionar campus/,
    );
    const id = randomUUID();
    const form = {
      context_binding: hash(admin),
      id,
      name: "Context & fixture",
      active: "true",
    };
    assert.equal(
      (await http("/auth/organization/campuses", admin, form, true)).status,
      303,
    );
    assert.equal((await http(path, admin, { campus_id: id })).status, 200);
    assert.equal(
      (
        await http(
          "/auth/organization/campuses",
          admin,
          { ...form, revision: "1", active: "false" },
          true,
        )
      ).status,
      303,
    );
    assert.equal((await http(path, admin, { campus_id: id })).status, 404);
    assert.equal((await (await http(path, admin)).json()).campus_id, null);
    const attempt = await begin(admin, B);
    verified = { ...identity, subject: "different-subject" };
    assert.equal((await callback(admin, attempt)).status, 401);
    assert.equal((await http(path, admin)).status, 200);
    verified = identity;
    const switched = await callback(admin, await begin(admin, B));
    assert.equal(switched.status, 303);
    const newSession = switched.headers
      .getSetCookie()
      .find((c) => c.startsWith("aul-session="))
      .split(";")[0]
      .slice("aul-session=".length);
    assert.equal((await http(path, admin)).status, 401);
    const fresh = await (await http(path, newSession)).json();
    assert.equal(fresh.institution.id, B);
    assert.equal(fresh.campus_id, null);
    assert.ok(!fresh.campuses.some((c) => c.id === campusA));
    assert.equal(
      (await http("/auth/organization/campuses", newSession, form, true))
        .status,
      409,
    );
    assert.equal(
      (await http(path, newSession, { campus_id: campusA })).status,
      404,
    );
    assert.equal(
      (await http(path, newSession, { campus_id: campusB })).status,
      200,
    );
    assert.equal(
      (await (await http(path, newSession)).json()).campus_id,
      campusB,
    );
    assert.equal(
      (await http("/api/v1/campuses/" + campusA, newSession)).status,
      404,
    );
    assert.equal(
      (await http("/api/v1/campuses/" + campusB, newSession)).status,
      200,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM aulentis.security_events WHERE actor_subject=$1 AND action='context.retired'",
          [subject],
        )
      ).rows[0].n,
      1,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
    await db.end();
  }
});
