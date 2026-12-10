// Read a synthetic request from stdin; credentials and invitation never appear in argv or logs.
import { createPool } from "../packages/database/security/pool.mjs";
import { provisionInstitution } from "../packages/database/security/onboarding.mjs";
if (
  process.env.AULENTIS_MODE !== "demo" ||
  !process.env.ONBOARDING_DATABASE_URL
)
  throw new Error(
    "Synthetic onboarding requires explicit demo mode and separate operator connection",
  );
const pool = createPool(process.env.ONBOARDING_DATABASE_URL);
try {
  let raw = "";
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > 4096) throw new Error("Input too large");
  }
  const result = await provisionInstitution(pool, JSON.parse(raw));
  process.stdout.write(JSON.stringify(result) + "\n");
} catch {
  process.stderr.write("Onboarding rejected\n");
  process.exitCode = 1;
} finally {
  await pool.end();
}
