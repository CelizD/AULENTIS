// Server-only. Identity must be verified by F03; never construct it from HTTP headers.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class DatabaseError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
export async function withTenant(pool, identity, operation) {
  if (
    !uuid.test(identity?.institutionId ?? "") ||
    typeof identity?.subject !== "string" ||
    !identity.subject.length ||
    identity.subject.length > 200
  )
    throw new DatabaseError("ACCESS_DENIED");
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.institution_id',$1,true)", [
      identity.institutionId,
    ]);
    const membership = await client.query(
      `SELECT m.role FROM aulentis.memberships m
      JOIN aulentis.institutions i ON i.id=m.institution_id
      WHERE m.institution_id=$1 AND m.subject=$2 AND m.active AND i.active`,
      [identity.institutionId, identity.subject],
    );
    if (!membership.rowCount) throw new DatabaseError("ACCESS_DENIED");
    const result = await operation(client, {
      ...identity,
      role: membership.rows[0].role,
    });
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    if (error instanceof DatabaseError) throw error;
    // Never propagate SQL text, constraint detail, values or credentials.
    throw new DatabaseError(
      error.code === "23505" ? "CONFLICT" : "DATABASE_FAILURE",
    );
  } finally {
    client.release(discard);
  }
}
export async function updateRecord(pool, identity, input) {
  if (
    !uuid.test(input?.id ?? "") ||
    !uuid.test(input?.operationId ?? "") ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 1 ||
    !input.values ||
    typeof input.values !== "object" ||
    Array.isArray(input.values)
  )
    throw new DatabaseError("INVALID_INPUT");
  // F06 must validate fields against the published schema before exposing writes.
  return withTenant(pool, identity, async (client, actor) => {
    if (!["admin", "designer", "requester"].includes(actor.role))
      throw new DatabaseError("ACCESS_DENIED");
    const result = await client.query(
      `UPDATE aulentis.records SET values_json=$1,revision=revision+1,updated_at=now()
      WHERE institution_id=$2 AND id=$3 AND revision=$4 AND status='draft' RETURNING revision`,
      [
        JSON.stringify(input.values),
        actor.institutionId,
        input.id,
        input.expectedRevision,
      ],
    );
    if (!result.rowCount) throw new DatabaseError("CONFLICT");
    const revision = result.rows[0].revision;
    await client.query(
      `INSERT INTO aulentis.outbox(institution_id,operation_id,record_id,revision,event_type)
      VALUES($1,$2,$3,$4,'record.updated')`,
      [actor.institutionId, input.operationId, input.id, revision],
    );
    await client.query(
      `INSERT INTO aulentis.audit_events(institution_id,actor_subject,action,target_id,correlation_id)
      VALUES($1,$2,'record.updated',$3,$4)`,
      [actor.institutionId, actor.subject, input.id, input.operationId],
    );
    return { revision };
  });
}
