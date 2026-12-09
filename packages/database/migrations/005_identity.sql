-- F03: tenant scoped identities, session hashes and one-time invitations.
CREATE TABLE aulentis.sessions (
 institution_id uuid NOT NULL,
 token_hash text NOT NULL CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 subject text NOT NULL,
 provider_sid text NOT NULL,
 mfa boolean NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 PRIMARY KEY(institution_id,token_hash),
 FOREIGN KEY(institution_id,subject) REFERENCES aulentis.memberships(institution_id,subject),
 CHECK(expires_at > created_at)
);
CREATE INDEX sessions_subject_idx ON aulentis.sessions(institution_id,subject);
CREATE TABLE aulentis.invitations (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 token_hash text NOT NULL CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 200),
 role text NOT NULL CHECK(role IN ('designer','reviewer','requester','auditor')),
 created_by text NOT NULL,
 expires_at timestamptz NOT NULL,
 used_at timestamptz,
 PRIMARY KEY(institution_id,token_hash),
 FOREIGN KEY(institution_id,created_by) REFERENCES aulentis.memberships(institution_id,subject)
);
CREATE TABLE aulentis.security_events (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 actor_subject text NOT NULL,
 action text NOT NULL CHECK(action IN ('login','logout','denied','invitation.created','invitation.accepted','membership.suspended')),
 at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id)
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['sessions','invitations','security_events'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY tenant_scope ON aulentis.%I TO aulentis_runtime USING (institution_id=aulentis.current_tenant()) WITH CHECK (institution_id=aulentis.current_tenant())',t);
  EXECUTE format('REVOKE ALL ON aulentis.%I FROM PUBLIC',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT ON aulentis.sessions,aulentis.invitations TO aulentis_runtime;
GRANT UPDATE(revoked_at) ON aulentis.sessions TO aulentis_runtime;
GRANT UPDATE(used_at) ON aulentis.invitations TO aulentis_runtime;
GRANT INSERT ON aulentis.security_events TO aulentis_runtime;
GRANT INSERT ON aulentis.memberships TO aulentis_runtime;
GRANT UPDATE(active) ON aulentis.memberships TO aulentis_runtime;
-- Scope grants are independent of role; no grant means no access to scoped resources.
CREATE TABLE aulentis.scope_grants (
 institution_id uuid NOT NULL,
 subject text NOT NULL,
 campus_id uuid NOT NULL,
 department_id uuid,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,campus_id) REFERENCES aulentis.campuses(institution_id,id),
 FOREIGN KEY(institution_id,campus_id,department_id) REFERENCES aulentis.departments(institution_id,campus_id,id)
);
ALTER TABLE aulentis.scope_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.scope_grants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON aulentis.scope_grants TO aulentis_runtime USING (institution_id=aulentis.current_tenant()) WITH CHECK (institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.scope_grants TO aulentis_runtime;
-- Narrow cross-tenant revocation by verified provider session ID. No data returned.
CREATE INDEX sessions_provider_idx ON aulentis.sessions(provider_sid);
CREATE POLICY provider_revocation ON aulentis.sessions TO aulentis_migrator
 USING (provider_sid = nullif(current_setting('app.provider_sid',true),''))
 WITH CHECK (provider_sid = nullif(current_setting('app.provider_sid',true),''));
CREATE FUNCTION aulentis.revoke_provider_session(sid text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
BEGIN
 IF sid IS NULL OR length(sid) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'invalid session'; END IF;
 PERFORM set_config('app.provider_sid',sid,true);
 UPDATE aulentis.sessions SET revoked_at=now() WHERE provider_sid=sid AND revoked_at IS NULL;
 PERFORM set_config('app.provider_sid','',true);
END $$;
REVOKE ALL ON FUNCTION aulentis.revoke_provider_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.revoke_provider_session(text) TO aulentis_runtime;
-- Keycloak's signed logout may describe one provider sid and the account subject.
-- Global logout deliberately invalidates every local session for that verified account.
CREATE POLICY provider_subject_revocation ON aulentis.sessions TO aulentis_migrator
 USING (subject = nullif(current_setting('app.provider_subject',true),''))
 WITH CHECK (subject = nullif(current_setting('app.provider_subject',true),''));
CREATE INDEX sessions_provider_subject_idx ON aulentis.sessions(subject);
CREATE FUNCTION aulentis.revoke_provider_subject(account text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
BEGIN
 IF account IS NULL OR length(account) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'invalid subject'; END IF;
 PERFORM set_config('app.provider_subject',account,true);
 UPDATE aulentis.sessions SET revoked_at=now() WHERE subject=account AND revoked_at IS NULL;
 PERFORM set_config('app.provider_subject','',true);
END $$;
REVOKE ALL ON FUNCTION aulentis.revoke_provider_subject(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.revoke_provider_subject(text) TO aulentis_runtime;
