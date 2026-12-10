-- F04.06: audited onboarding metadata, append-only history and tenant-local reads.
CREATE TABLE aulentis.onboarding_events (
 institution_id uuid PRIMARY KEY REFERENCES aulentis.institutions(id),
 campus_id uuid NOT NULL,
 at timestamptz NOT NULL,
 FOREIGN KEY(institution_id,campus_id) REFERENCES aulentis.campuses(institution_id,id)
);
ALTER TABLE aulentis.onboarding_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.onboarding_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.onboarding_events FROM PUBLIC;
CREATE POLICY tenant_scope ON aulentis.onboarding_events FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY onboarding_audit_insert ON aulentis.onboarding_events FOR INSERT TO aulentis_migrator WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.onboarding_events,aulentis.organization_events,aulentis.membership_events,aulentis.security_events TO aulentis_runtime;
DO $$
DECLARE receipt record;
BEGIN
 FOR receipt IN SELECT institution_id,campus_id,created_at FROM aulentis.onboarding_receipts LOOP
  PERFORM set_config('app.institution_id',receipt.institution_id::text,true);
  INSERT INTO aulentis.onboarding_events VALUES(receipt.institution_id,receipt.campus_id,receipt.created_at);
 END LOOP;
 PERFORM set_config('app.institution_id','',true);
END $$;
CREATE FUNCTION aulentis.record_onboarding_event() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO aulentis.onboarding_events VALUES(NEW.institution_id,NEW.campus_id,NEW.created_at);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.record_onboarding_event() FROM PUBLIC;
CREATE TRIGGER record_onboarding_event AFTER INSERT ON aulentis.onboarding_receipts FOR EACH ROW EXECUTE FUNCTION aulentis.record_onboarding_event();
ALTER TABLE aulentis.security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE aulentis.security_events ADD CHECK(action IN ('login','logout','denied','invitation.created','invitation.accepted','membership.suspended','context.campus_changed','context.retired','operation.invalid','operation.conflict'));
CREATE INDEX organization_audit_order ON aulentis.organization_events(institution_id,at DESC,id DESC);
CREATE INDEX membership_audit_order ON aulentis.membership_events(institution_id,at DESC,id DESC);
CREATE INDEX security_audit_order ON aulentis.security_events(institution_id,at DESC,id DESC);
