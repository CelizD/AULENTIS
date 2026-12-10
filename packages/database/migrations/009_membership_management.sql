-- F04.03: membership revision, last-admin protection and explicit scoped grants.
ALTER TABLE aulentis.memberships ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK(revision>0);
GRANT UPDATE(role,revision) ON aulentis.memberships TO aulentis_runtime;
ALTER TABLE aulentis.scope_grants ADD CONSTRAINT scope_grants_unique UNIQUE NULLS NOT DISTINCT(institution_id,subject,campus_id,department_id);
GRANT INSERT,DELETE ON aulentis.scope_grants TO aulentis_runtime;
ALTER TABLE aulentis.security_notices DROP CONSTRAINT security_notices_action_check;
ALTER TABLE aulentis.security_notices ADD CHECK(action IN ('membership.suspended','invitation.accepted','membership.reactivated','membership.role_changed','membership.scope_changed'));
CREATE TABLE aulentis.membership_events (
 institution_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 actor_subject text NOT NULL, target_subject text NOT NULL,
 action text NOT NULL CHECK(action IN ('role','suspend','reactivate','grant','revoke')),
 revision integer NOT NULL CHECK(revision>0), role text NOT NULL,
 campus_id uuid, department_id uuid, at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,target_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
ALTER TABLE aulentis.membership_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.membership_events FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON aulentis.membership_events TO aulentis_runtime
 USING(institution_id=aulentis.current_tenant()) WITH CHECK(institution_id=aulentis.current_tenant());
REVOKE ALL ON aulentis.membership_events FROM PUBLIC;
GRANT INSERT ON aulentis.membership_events TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_membership() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(OLD.institution_id::text,80402));
 IF NEW.institution_id<>OLD.institution_id OR NEW.subject<>OLD.subject THEN
  RAISE EXCEPTION 'immutable membership' USING ERRCODE='23514';
 END IF;
 IF OLD.active AND OLD.role='admin' AND (NOT NEW.active OR NEW.role<>'admin')
 AND NOT EXISTS(SELECT 1 FROM aulentis.memberships m WHERE m.institution_id=OLD.institution_id AND m.subject<>OLD.subject AND m.active AND m.role='admin')
 THEN RAISE EXCEPTION 'last administrator' USING ERRCODE='23514'; END IF;
 IF NEW.role<>OLD.role OR NEW.active<>OLD.active THEN
  NEW.revision:=OLD.revision+1;
 ELSIF NEW.revision<>OLD.revision AND NEW.revision<>OLD.revision+1 THEN
  RAISE EXCEPTION 'invalid revision' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_membership() FROM PUBLIC;
CREATE TRIGGER guard_membership BEFORE UPDATE ON aulentis.memberships FOR EACH ROW EXECUTE FUNCTION aulentis.guard_membership();
CREATE FUNCTION aulentis.guard_scope_grant() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT EXISTS(SELECT 1 FROM aulentis.memberships m WHERE m.institution_id=NEW.institution_id AND m.subject=NEW.subject AND m.active AND m.role<>'admin')
 OR NOT EXISTS(SELECT 1 FROM aulentis.campuses c WHERE c.institution_id=NEW.institution_id AND c.id=NEW.campus_id AND c.active)
 OR (NEW.department_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM aulentis.departments d WHERE d.institution_id=NEW.institution_id AND d.campus_id=NEW.campus_id AND d.id=NEW.department_id AND d.active))
 THEN RAISE EXCEPTION 'invalid scope' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_scope_grant() FROM PUBLIC;
CREATE TRIGGER guard_scope_grant BEFORE INSERT ON aulentis.scope_grants FOR EACH ROW EXECUTE FUNCTION aulentis.guard_scope_grant();
