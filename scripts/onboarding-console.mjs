// Local synthetic operator console. Never mount this on the public API.
import { createServer } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createPool } from "../packages/database/security/pool.mjs";
import { provisionInstitution } from "../packages/database/security/onboarding.mjs";

const digest = (value) => createHash("sha256").update(value).digest();
const html = (inner) =>
  '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AULENTIS · Alta institucional</title><main><h1>Alta institucional de prueba</h1>' +
  inner +
  "</main></html>";
const form = html(
  '<p>Solo datos ficticios. Conserva la misma clave y el mismo token para reintentar.</p><form method="post" action="/"><p><label>Clave de idempotencia (UUID) <input name="requestId" required></label></p><p><label>Identificador <input name="slug" maxlength="80" required></label></p><p><label>Institución <input name="name" maxlength="160" required></label></p><p><label>Campus inicial <input name="campus" maxlength="160" required></label></p><p><label>Subject OIDC del administrador <input name="subject" maxlength="200" required></label></p><p><label>Token de invitación (43 caracteres base64url) <input name="invitation" type="password" minlength="43" maxlength="43" autocomplete="off" required></label></p><p><label>Idioma <select name="locale"><option>es-MX</option><option>en-US</option></select></label></p><p><label>Zona horaria IANA <input name="timezone" value="America/Tijuana" required></label></p><p><label>Moneda <select name="currency"><option>MXN</option><option>USD</option></select></label></p><button>Crear institución</button></form>',
);
export function createOnboardingConsole({ password, provision, origin }) {
  if (
    typeof password !== "string" ||
    password.length < 32 ||
    !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)
  )
    throw new Error("Invalid local operator console configuration");
  const expected = digest(
    "Basic " + Buffer.from("operator:" + password).toString("base64"),
  );
  return createServer(async (req, res) => {
    const send = (status, content, extra = {}) => {
      res.writeHead(status, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "referrer-policy": "same-origin",
        "content-security-policy":
          "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        ...extra,
      });
      res.end(content);
    };
    if (
      req.socket.remoteAddress !== "127.0.0.1" ||
      req.headers.host !== new URL(origin).host
    )
      return send(403, html("<p>Acceso denegado.</p>"));
    if (!timingSafeEqual(digest(req.headers.authorization ?? ""), expected))
      return send(401, html("<p>Acceso de operador requerido.</p>"), {
        "www-authenticate": 'Basic realm="AULENTIS synthetic onboarding"',
      });
    if (req.url !== "/") return send(404, html("<p>No encontrado.</p>"));
    if (req.method === "GET") return send(200, form);
    if (req.method !== "POST" || req.headers.origin !== origin)
      return send(403, html("<p>Acceso denegado.</p>"));
    if (
      req.headers["content-type"]?.split(";")[0] !==
      "application/x-www-form-urlencoded"
    )
      return send(415, html("<p>Formato no válido.</p>"));
    try {
      let bytes = 0;
      const chunks = [];
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 4096)
          return send(413, html("<p>Solicitud demasiado grande.</p>"));
        chunks.push(chunk);
      }
      const data = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
      const names = [
        "requestId",
        "slug",
        "name",
        "campus",
        "subject",
        "invitation",
        "locale",
        "timezone",
        "currency",
      ];
      if (
        names.some((key) => data.getAll(key).length !== 1) ||
        [...data.keys()].length !== names.length
      )
        return send(400, html("<p>Solicitud no válida.</p>"));
      const result = await provision(Object.fromEntries(data));
      // Only UUID outputs are rendered; no untrusted names, subjects or credentials.
      if (
        ![result.institution_id, result.campus_id].every(
          (v) => typeof v === "string" && /^[a-f0-9-]{36}$/i.test(v),
        )
      )
        throw new Error("Invalid result");
      return send(
        200,
        html(
          "<p>Institución: <code>" +
            result.institution_id +
            "</code></p><p>Campus: <code>" +
            result.campus_id +
            "</code></p><p>El administrador debe usar su invitación y MFA en /auth.</p><a href='/'>Volver</a>",
        ),
      );
    } catch {
      return send(
        400,
        html(
          "<p>Alta rechazada. Verifica los datos o la clave de idempotencia.</p><a href='/'>Volver</a>",
        ),
      );
    }
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (
    process.env.AULENTIS_MODE !== "demo" ||
    !process.env.ONBOARDING_DATABASE_URL
  )
    throw new Error("Synthetic mode and operator connection required");
  const origin = "http://127.0.0.1:39035";
  const pool = createPool(process.env.ONBOARDING_DATABASE_URL);
  const server = createOnboardingConsole({
    password: process.env.ONBOARDING_CONSOLE_PASSWORD,
    origin,
    provision: (input) => provisionInstitution(pool, input),
  });
  server.listen(39035, "127.0.0.1");
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => server.close(() => void pool.end()));
}
