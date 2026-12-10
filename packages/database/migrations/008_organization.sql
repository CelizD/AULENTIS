-- F04.02: tenant-composite hierarchy, immutable placement and historical rows.
ALTER TABLE aulentis.campuses ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK(revision>0);
ALTER TABLE aulentis.departments ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK(revision>0);
CREATE TABLE aulentis.buildings (
 institution_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), campus_id uuid NOT NULL,
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 160), active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id), UNIQUE(institution_id,campus_id,id), UNIQUE(institution_id,campus_id,name),
 FOREIGN KEY(institution_id,campus_id) REFERENCES aulentis.campuses(institution_id,id)
);
ALTER TABLE aulentis.departments ADD COLUMN parent_id uuid, ADD COLUMN building_id uuid,
 ADD FOREIGN KEY(institution_id,campus_id,parent_id) REFERENCES aulentis.departments(institution_id,campus_id,id),
 ADD FOREIGN KEY(institution_id,campus_id,building_id) REFERENCES aulentis.buildings(institution_id,campus_id,id),
 ADD CHECK(parent_id IS DISTINCT FROM id);
CREATE TABLE aulentis.positions (
 institution_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), department_id uuid NOT NULL,
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 160), active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id), UNIQUE(institution_id,department_id,name),
 FOREIGN KEY(institution_id,department_id) REFERENCES aulentis.departments(institution_id,id)
);
CREATE TABLE aulentis.organization_events (
 institution_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), actor_subject text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('campuses','buildings','departments','positions')),
 target_id uuid NOT NULL, action text NOT NULL CHECK(action IN ('created','updated','deactivated','reactivated')),
 revision integer NOT NULL CHECK(revision>0), at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id), FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['buildings','positions','organization_events'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY tenant_scope ON aulentis.%I TO aulentis_runtime USING (institution_id=aulentis.current_tenant()) WITH CHECK (institution_id=aulentis.current_tenant())',t);
  EXECUTE format('REVOKE ALL ON aulentis.%I FROM PUBLIC',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT ON aulentis.buildings,aulentis.positions TO aulentis_runtime;
GRANT INSERT ON aulentis.campuses,aulentis.departments,aulentis.organization_events TO aulentis_runtime;
GRANT UPDATE(name,active,revision) ON aulentis.campuses,aulentis.buildings,aulentis.positions TO aulentis_runtime;
GRANT UPDATE(name,active,revision,parent_id,building_id) ON aulentis.departments TO aulentis_runtime;
CREATE INDEX org_dept_parent ON aulentis.departments(institution_id,campus_id,parent_id);
CREATE INDEX org_dept_building ON aulentis.departments(institution_id,campus_id,building_id);
CREATE INDEX org_position_department ON aulentis.positions(institution_id,department_id);
-- Same tenant lock is required before future writes to dependent apps/grants.
CREATE FUNCTION aulentis.guard_organization() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF length(trim(NEW.name)) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'invalid name' USING ERRCODE='22023'; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.institution_id<>OLD.institution_id OR NEW.id<>OLD.id OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'invalid revision or identity' USING ERRCODE='23514'; END IF;
  IF TG_TABLE_NAME IN ('buildings','departments') THEN
   IF NEW.campus_id<>OLD.campus_id THEN RAISE EXCEPTION 'immutable campus' USING ERRCODE='23514'; END IF;
  ELSIF TG_TABLE_NAME='positions' THEN
   IF NEW.department_id<>OLD.department_id THEN RAISE EXCEPTION 'immutable department' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 IF TG_TABLE_NAME IN ('buildings','departments') AND NEW.active THEN
  IF NOT EXISTS(SELECT 1 FROM aulentis.campuses c WHERE c.institution_id=NEW.institution_id AND c.id=NEW.campus_id AND c.active)
  THEN RAISE EXCEPTION 'inactive or missing parent' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_TABLE_NAME='departments' THEN
  IF NEW.parent_id IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM aulentis.departments d WHERE d.institution_id=NEW.institution_id AND d.campus_id=NEW.campus_id AND d.id=NEW.parent_id AND (d.active OR NOT NEW.active))
   THEN RAISE EXCEPTION 'invalid parent' USING ERRCODE='23514'; END IF;
   IF EXISTS(WITH RECURSIVE ancestors(id,parent_id) AS (
     SELECT d.id,d.parent_id FROM aulentis.departments d WHERE d.institution_id=NEW.institution_id AND d.id=NEW.parent_id
     UNION SELECT d.id,d.parent_id FROM aulentis.departments d JOIN ancestors a ON d.id=a.parent_id WHERE d.institution_id=NEW.institution_id
    ) SELECT 1 FROM ancestors WHERE id=NEW.id) OR NEW.parent_id=NEW.id
   THEN RAISE EXCEPTION 'cycle' USING ERRCODE='23514'; END IF;
  END IF;
  IF NEW.building_id IS NOT NULL AND NEW.active AND NOT EXISTS(SELECT 1 FROM aulentis.buildings b WHERE b.institution_id=NEW.institution_id AND b.campus_id=NEW.campus_id AND b.id=NEW.building_id AND b.active)
   THEN RAISE EXCEPTION 'invalid building' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_TABLE_NAME='positions' AND NEW.active THEN
  IF NOT EXISTS(SELECT 1 FROM aulentis.departments d WHERE d.institution_id=NEW.institution_id AND d.id=NEW.department_id AND d.active)
   THEN RAISE EXCEPTION 'inactive or missing department' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_OP='UPDATE' AND OLD.active AND NOT NEW.active THEN
  IF TG_TABLE_NAME='campuses' THEN
   IF EXISTS(SELECT 1 FROM aulentis.buildings WHERE institution_id=NEW.institution_id AND campus_id=NEW.id AND active)
    OR EXISTS(SELECT 1 FROM aulentis.departments WHERE institution_id=NEW.institution_id AND campus_id=NEW.id AND active)
    OR EXISTS(SELECT 1 FROM aulentis.applications WHERE institution_id=NEW.institution_id AND campus_id=NEW.id)
    OR EXISTS(SELECT 1 FROM aulentis.scope_grants WHERE institution_id=NEW.institution_id AND campus_id=NEW.id)
   THEN RAISE EXCEPTION 'dependent campus' USING ERRCODE='23514'; END IF;
  ELSIF TG_TABLE_NAME='buildings' THEN
   IF EXISTS(SELECT 1 FROM aulentis.departments WHERE institution_id=NEW.institution_id AND building_id=NEW.id AND active)
   THEN RAISE EXCEPTION 'dependent building' USING ERRCODE='23514'; END IF;
  ELSIF TG_TABLE_NAME='departments' THEN
   IF EXISTS(SELECT 1 FROM aulentis.departments WHERE institution_id=NEW.institution_id AND parent_id=NEW.id AND active)
    OR EXISTS(SELECT 1 FROM aulentis.positions WHERE institution_id=NEW.institution_id AND department_id=NEW.id AND active)
    OR EXISTS(SELECT 1 FROM aulentis.applications WHERE institution_id=NEW.institution_id AND department_id=NEW.id)
    OR EXISTS(SELECT 1 FROM aulentis.scope_grants WHERE institution_id=NEW.institution_id AND department_id=NEW.id)
   THEN RAISE EXCEPTION 'dependent department' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_organization() FROM PUBLIC;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['campuses','buildings','departments','positions'] LOOP
  EXECUTE format('CREATE TRIGGER guard_organization BEFORE INSERT OR UPDATE ON aulentis.%I FOR EACH ROW EXECUTE FUNCTION aulentis.guard_organization()',t);
 END LOOP;
END $$;
