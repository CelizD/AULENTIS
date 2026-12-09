import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { config, requestId, logRecord } from "@aulentis/runtime";
import { errorEnvelope, health } from "@aulentis/contracts";
/** @param {{ready?:()=>boolean|Promise<boolean>,logger?:(line:string)=>void}} [options] */
export function createApi({ ready = () => true, logger = console.log } = {}) {
  return createServer(async (req, res) => {
    const started = Date.now();
    const id = requestId(req.headers["x-request-id"]);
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
  const server = createApi();
  server.listen(port, "0.0.0.0");
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => server.close());
}
