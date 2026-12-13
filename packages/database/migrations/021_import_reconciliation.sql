-- Independent source totals are retained only for newly confirmed batches.
CREATE INDEX import_outcomes_history_idx ON aulentis.import_outcomes(institution_id,created_at DESC,stage_id DESC);
CREATE TABLE aulentis.import_reconciliations (
 institution_id uuid NOT NULL,
 stage_id uuid NOT NULL,
 source_count integer NOT NULL CHECK(source_count BETWEEN 1 AND 100),
 skipped_count integer NOT NULL CHECK(skipped_count BETWEEN 0 AND 2001),
 source_money jsonb NOT NULL CHECK(jsonb_typeof(source_money)='array' AND jsonb_array_length(source_money)<=40 AND octet_length(source_money::text)<=8192),
 PRIMARY KEY(institution_id,stage_id),
 FOREIGN KEY(institution_id,stage_id) REFERENCES aulentis.import_outcomes(institution_id,stage_id)
);
CREATE TABLE aulentis.import_reversals (
 institution_id uuid NOT NULL,
 stage_id uuid NOT NULL,
 idempotency_key text NOT NULL CHECK(idempotency_key ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),
 actor_subject text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,stage_id),
 UNIQUE(institution_id,idempotency_key),
 FOREIGN KEY(institution_id,stage_id) REFERENCES aulentis.import_outcomes(institution_id,stage_id),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
ALTER TABLE aulentis.import_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.import_reconciliations FORCE ROW LEVEL SECURITY;
ALTER TABLE aulentis.import_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.import_reversals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.import_reconciliations,aulentis.import_reversals FROM PUBLIC;
CREATE POLICY reconciliation_read ON aulentis.import_reconciliations FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY reconciliation_insert ON aulentis.import_reconciliations FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
CREATE POLICY reversal_read ON aulentis.import_reversals FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY reversal_insert ON aulentis.import_reversals FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.import_reconciliations,aulentis.import_reversals TO aulentis_runtime;
GRANT INSERT(institution_id,stage_id,source_count,skipped_count,source_money) ON aulentis.import_reconciliations TO aulentis_runtime;
GRANT INSERT(institution_id,stage_id,idempotency_key,actor_subject) ON aulentis.import_reversals TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_import_reconciliation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT EXISTS (SELECT 1 FROM aulentis.import_outcomes o JOIN aulentis.import_stages s
  ON s.institution_id=o.institution_id AND s.id=o.stage_id
  WHERE o.institution_id=NEW.institution_id AND o.stage_id=NEW.stage_id AND o.state='committed'
  AND o.created_at=now() AND o.row_count=NEW.source_count AND s.valid=NEW.source_count
  AND s.skipped=NEW.skipped_count AND s.invalid=0)
 THEN RAISE EXCEPTION 'invalid reconciliation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_import_reconciliation() FROM PUBLIC;
CREATE TRIGGER import_reconciliation_guard BEFORE INSERT ON aulentis.import_reconciliations FOR EACH ROW EXECUTE FUNCTION aulentis.guard_import_reconciliation();
-- Journal first, then compensate all linked revisions in the same tenant transaction.
CREATE FUNCTION aulentis.guard_import_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE o aulentis.import_outcomes%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO o FROM aulentis.import_outcomes WHERE institution_id=NEW.institution_id AND stage_id=NEW.stage_id;
 IF o.state IS DISTINCT FROM 'committed' OR
 NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND active AND role='admin') OR
 o.schema_revision IS DISTINCT FROM (SELECT max(revision) FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=o.entity_id AND state='published') OR
 (SELECT state FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=o.entity_id ORDER BY revision DESC LIMIT 1)='retired' OR
 EXISTS (SELECT 1 FROM aulentis.import_record_links l WHERE l.institution_id=NEW.institution_id AND l.stage_id=NEW.stage_id AND
   l.revision IS DISTINCT FROM (SELECT max(revision) FROM aulentis.studio_record_revisions r WHERE r.institution_id=l.institution_id AND r.entity_id=l.entity_id AND r.record_id=l.record_id))
 THEN RAISE EXCEPTION 'unsafe import reversal' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_import_reversal() FROM PUBLIC;
CREATE TRIGGER import_reversal_guard BEFORE INSERT ON aulentis.import_reversals FOR EACH ROW EXECUTE FUNCTION aulentis.guard_import_reversal();
CREATE FUNCTION aulentis.check_import_reversal() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE expected integer; actual integer;
BEGIN
 SELECT row_count INTO expected FROM aulentis.import_outcomes WHERE institution_id=NEW.institution_id AND stage_id=NEW.stage_id;
 SELECT count(*) INTO actual FROM aulentis.import_record_links l
 JOIN aulentis.studio_record_revisions imported ON imported.institution_id=l.institution_id AND imported.entity_id=l.entity_id AND imported.record_id=l.record_id AND imported.revision=l.revision
 JOIN aulentis.studio_record_revisions compensation ON compensation.institution_id=l.institution_id AND compensation.entity_id=l.entity_id AND compensation.record_id=l.record_id AND compensation.revision=l.revision+1
 LEFT JOIN aulentis.studio_record_revisions previous ON previous.institution_id=l.institution_id AND previous.entity_id=l.entity_id AND previous.record_id=l.record_id AND previous.revision=l.previous_revision
 WHERE l.institution_id=NEW.institution_id AND l.stage_id=NEW.stage_id AND
 compensation.actor_subject=NEW.actor_subject AND compensation.created_at=NEW.created_at AND
 compensation.schema_revision=imported.schema_revision AND
 ((l.previous_revision=0 AND compensation.deleted AND compensation.values_json=imported.values_json) OR
  (l.previous_revision>0 AND NOT compensation.deleted AND NOT previous.deleted AND compensation.values_json=previous.values_json)) AND
 compensation.revision=(SELECT max(revision) FROM aulentis.studio_record_revisions r WHERE r.institution_id=l.institution_id AND r.entity_id=l.entity_id AND r.record_id=l.record_id);
 IF expected IS NULL OR actual<>expected THEN
  RAISE EXCEPTION 'incomplete import reversal' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION aulentis.check_import_reversal() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER import_reversal_complete AFTER INSERT ON aulentis.import_reversals DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.check_import_reversal();
-- Existing F07.04 outcomes remain valid; all future committed outcomes require source evidence.
CREATE FUNCTION aulentis.check_import_reconciliation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.state='committed' AND NOT EXISTS(SELECT 1 FROM aulentis.import_reconciliations r WHERE r.institution_id=NEW.institution_id AND r.stage_id=NEW.stage_id)
 THEN RAISE EXCEPTION 'missing import reconciliation' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION aulentis.check_import_reconciliation() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER import_reconciliation_complete AFTER INSERT ON aulentis.import_outcomes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.check_import_reconciliation();
