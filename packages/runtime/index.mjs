import { randomUUID } from "node:crypto";
/** @param {NodeJS.ProcessEnv} env */
export function config(env = process.env) {
  const mode = env.AULENTIS_MODE ?? "demo";
  const port = Number(env.PORT ?? "3001");
  if (
    mode !== "demo" ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !/^\d+$/.test(env.PORT ?? "3001")
  )
    throw new Error("Invalid runtime configuration");
  return { mode, port };
}
/** @param {unknown} value */
export function requestId(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
    ? value
    : randomUUID();
}
/** @param {{requestId:string,route:"live"|"ready"|"unknown",status:number,durationMs:number}} data */
export function logRecord(data) {
  // Allowlist only; never log headers, request body, URLs or exception text.
  return JSON.stringify({
    event: "http.request",
    requestId: requestId(data.requestId),
    route: ["live", "ready"].includes(data.route) ? data.route : "unknown",
    status: data.status,
    durationMs: data.durationMs,
  });
}
