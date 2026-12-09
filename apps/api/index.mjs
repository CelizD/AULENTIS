import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { config, requestId, logRecord } from "@aulentis/runtime";
import { securityHandler } from "./security.mjs";
import { createSecurityStore } from "@aulentis/database/security/store.mjs";
import { createPool } from "@aulentis/database/security/pool.mjs";
import { errorEnvelope, health } from "@aulentis/contracts";
/** @param {{ready?:()=>boolean|Promise<boolean>,logger?:(line:string)=>void,security?:ReturnType<typeof securityHandler>}} [options] */
export function createApi({
  ready = () => true,
  logger = console.log,
  security,
} = {}) {
  return createServer(async (req, res) => {
    const started = Date.now();
    const id = requestId(req.headers["x-request-id"]);
    if (security) {
      try {
        if (await security(req, res, id)) {
          logger(
            logRecord({
              requestId: id,
              route: "unknown",
              status: res.statusCode,
              durationMs: Date.now() - started,
            }),
          );
          return;
        }
      } catch {
        res.writeHead(503, { "cache-control": "no-store" });
        res.end();
        return;
      }
    }
    const route =
      req.url === "/health/live"
        ? "live"
        : req.url === "/health/ready"
          ? "ready"
          : "unknown";
    let status = 200;
    /** @type {unknown} */
    let payload;
    try {
      if (req.method !== "GET" || route === "unknown") {
        status = 404;
        payload = errorEnvelope.parse({
          code: "NOT_FOUND",
          message: "Not found",
          requestId: id,
        });
      } else if (route === "ready" && !(await ready())) {
        status = 503;
        payload = health.parse({ status: "unavailable", requestId: id });
      } else payload = health.parse({ status: "ok", requestId: id });
    } catch {
      status = 503;
      payload = errorEnvelope.parse({
        code: "UNAVAILABLE",
        message: "Service unavailable",
        requestId: id,
      });
    }
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-request-id": id,
    });
    res.end(JSON.stringify(payload));
    logger(
      logRecord({
        requestId: id,
        route,
        status,
        durationMs: Date.now() - started,
      }),
    );
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { port } = config();
  // Explicit synthetic opt-in only. Production remains fail-closed.
  const enabled = process.env.AULENTIS_SECURITY_TEST === "1";
  if (enabled && !process.env.DATABASE_URL)
    throw new Error("Missing synthetic database configuration");
  const pool = enabled ? createPool(process.env.DATABASE_URL ?? "") : undefined;
  const security = pool
    ? securityHandler(
        {
          issuer: process.env.OIDC_ISSUER ?? "",
          origin: process.env.AUTH_ORIGIN ?? "",
          clientId: process.env.OIDC_CLIENT_ID ?? "",
          synthetic: true,
        },
        createSecurityStore(pool),
      )
    : undefined;
  const server = createApi({ security });
  server.listen(port, enabled ? "127.0.0.1" : "0.0.0.0");
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () =>
      server.close(() => {
        void pool?.end();
      }),
    );
}
