-- Non-tenant control-plane state; runtime can only invoke narrow functions.
CREATE TABLE aulentis.logout_receipts (
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL
);
CREATE INDEX logout_receipts_expiry ON aulentis.logout_receipts(expires_at);
CREATE TABLE aulentis.security_rate_windows (
 key_hash text NOT NULL CHECK(key_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL,
 hits integer NOT NULL CHECK(hits BETWEEN 1 AND 60),
 PRIMARY KEY(key_hash)
);
CREATE INDEX security_rate_windows_expiry ON aulentis.security_rate_windows(expires_at);
REVOKE ALL ON aulentis.logout_receipts,aulentis.security_rate_windows FROM PUBLIC;
CREATE FUNCTION aulentis.consume_provider_logout(receipt text, sid text, account text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $$
BEGIN
 DELETE FROM aulentis.logout_receipts WHERE expires_at < now();
 INSERT INTO aulentis.logout_receipts(token_hash,expires_at) VALUES(receipt,now()+interval '6 minutes')
 ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 IF sid IS NOT NULL THEN
  PERFORM aulentis.revoke_provider_session(sid);
 ELSIF account IS NOT NULL THEN
  PERFORM aulentis.revoke_provider_subject(account);
 ELSE
  RAISE EXCEPTION 'missing provider identity';
 END IF;
END $$;
REVOKE ALL ON FUNCTION aulentis.consume_provider_logout(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.consume_provider_logout(text,text,text) TO aulentis_runtime;
CREATE FUNCTION aulentis.consume_security_rate(rate_key text) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $$
DECLARE current_timepoint timestamptz := clock_timestamp();
BEGIN
 DELETE FROM aulentis.security_rate_windows WHERE expires_at < current_timepoint-interval '1 minute';
 INSERT INTO aulentis.security_rate_windows(key_hash,expires_at,hits) VALUES(rate_key,current_timepoint+interval '1 minute',1)
 ON CONFLICT(key_hash) DO UPDATE SET
  hits=CASE WHEN aulentis.security_rate_windows.expires_at<=current_timepoint THEN 1 ELSE aulentis.security_rate_windows.hits+1 END,
  expires_at=CASE WHEN aulentis.security_rate_windows.expires_at<=current_timepoint THEN current_timepoint+interval '1 minute' ELSE aulentis.security_rate_windows.expires_at END
 WHERE aulentis.security_rate_windows.expires_at<=current_timepoint OR aulentis.security_rate_windows.hits<60;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION aulentis.consume_security_rate(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.consume_security_rate(text) TO aulentis_runtime;
CREATE TABLE aulentis.security_notices (
 institution_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 subject text NOT NULL,
 action text NOT NULL CHECK(action IN ('membership.suspended','invitation.accepted')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,subject) REFERENCES aulentis.memberships(institution_id,subject)
);
ALTER TABLE aulentis.security_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.security_notices FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON aulentis.security_notices TO aulentis_runtime
 USING(institution_id=aulentis.current_tenant()) WITH CHECK(institution_id=aulentis.current_tenant());
REVOKE ALL ON aulentis.security_notices FROM PUBLIC;
GRANT INSERT,SELECT ON aulentis.security_notices TO aulentis_runtime;
CREATE INDEX security_notices_subject_idx ON aulentis.security_notices(institution_id,subject,created_at DESC);
