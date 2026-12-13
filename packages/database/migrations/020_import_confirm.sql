-- Terminal outcome survives expiration of the stage; no raw data in the journal.
CREATE TABLE aulentis.import_outcomes (
 institution_id uuid NOT NULL,
 stage_id uuid NOT NULL,
 receipt_id uuid NOT NULL,
 mapping_version integer NOT NULL,
 entity_id uuid NOT NULL,
 schema_revision integer NOT NULL,
 stage_hash text NOT NULL CHECK(stage_hash ~ '^[a-f0-9]{64}$'),
 idempotency_key text NOT NULL CHECK(idempotency_key ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),
 state text NOT NULL CHECK(state IN ('committed','cancelled')),
 row_count integer NOT NULL CHECK(row_count BETWEEN 0 AND 100 AND ((state='cancelled' AND row_count=0) OR (state='committed' AND row_count>0))),
 actor_subject text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,stage_id),
 UNIQUE(institution_id,idempotency_key),
 UNIQUE(institution_id,stage_id,entity_id),
 FOREIGN KEY(institution_id,receipt_id,mapping_version) REFERENCES aulentis.import_mappings(institution_id,receipt_id,version),
 FOREIGN KEY(institution_id,entity_id,schema_revision) REFERENCES aulentis.studio_versions(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
CREATE TABLE aulentis.import_record_links (
 institution_id uuid NOT NULL,
 stage_id uuid NOT NULL,
 entity_id uuid NOT NULL,
 sheet integer NOT NULL CHECK(sheet BETWEEN 1 AND 10),
 source_row integer NOT NULL CHECK(source_row BETWEEN 1 AND 2001),
 record_id uuid NOT NULL,
 revision integer NOT NULL,
 previous_revision integer NOT NULL CHECK(previous_revision>=0 AND revision=previous_revision+1),
 PRIMARY KEY(institution_id,stage_id,source_row),
 UNIQUE(institution_id,stage_id,record_id),
 FOREIGN KEY(institution_id,stage_id,entity_id) REFERENCES aulentis.import_outcomes(institution_id,stage_id,entity_id),
 FOREIGN KEY(institution_id,entity_id,record_id,revision) REFERENCES aulentis.studio_record_revisions(institution_id,entity_id,record_id,revision)
);
ALTER TABLE aulentis.import_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.import_outcomes FORCE ROW LEVEL SECURITY;
ALTER TABLE aulentis.import_record_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.import_record_links FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.import_outcomes,aulentis.import_record_links FROM PUBLIC;
CREATE POLICY outcome_read ON aulentis.import_outcomes FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY outcome_insert ON aulentis.import_outcomes FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
CREATE POLICY link_read ON aulentis.import_record_links FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY link_insert ON aulentis.import_record_links FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.import_outcomes,aulentis.import_record_links TO aulentis_runtime;
GRANT INSERT(institution_id,stage_id,receipt_id,mapping_version,entity_id,schema_revision,stage_hash,idempotency_key,state,row_count,actor_subject) ON aulentis.import_outcomes TO aulentis_runtime;
GRANT INSERT(institution_id,stage_id,entity_id,sheet,source_row,record_id,revision,previous_revision) ON aulentis.import_record_links TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_import_outcome() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND role='admin' AND active)
 OR NOT EXISTS(SELECT 1 FROM aulentis.import_stages s WHERE s.institution_id=NEW.institution_id AND s.id=NEW.stage_id AND s.receipt_id=NEW.receipt_id AND s.mapping_version=NEW.mapping_version AND s.entity_id=NEW.entity_id AND s.schema_revision=NEW.schema_revision AND s.expires_at>now() AND (NEW.state='cancelled' OR (s.invalid=0 AND s.valid=NEW.row_count))) THEN
 RAISE EXCEPTION 'invalid outcome' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM aulentis.import_outcomes WHERE institution_id=NEW.institution_id)>=1000 THEN
 RAISE EXCEPTION 'outcome quota' USING ERRCODE='P0704'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_import_outcome() FROM PUBLIC;
CREATE TRIGGER import_outcome_guard BEFORE INSERT ON aulentis.import_outcomes FOR EACH ROW EXECUTE FUNCTION aulentis.guard_import_outcome();
-- A committed outcome cannot survive without exactly its full set of row links.
CREATE FUNCTION aulentis.check_import_links() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE expected integer; actual integer;
BEGIN
 SELECT row_count INTO expected FROM aulentis.import_outcomes WHERE institution_id=NEW.institution_id AND stage_id=NEW.stage_id;
 SELECT count(*) INTO actual FROM aulentis.import_record_links WHERE institution_id=NEW.institution_id AND stage_id=NEW.stage_id;
 IF expected IS NULL OR actual<>expected THEN
 RAISE EXCEPTION 'incomplete import links' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION aulentis.check_import_links() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER import_outcome_complete AFTER INSERT ON aulentis.import_outcomes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.check_import_links();
CREATE CONSTRAINT TRIGGER import_links_complete AFTER INSERT ON aulentis.import_record_links DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.check_import_links();
