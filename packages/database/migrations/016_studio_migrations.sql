-- Append-only execution receipts. No stored field values or mapping literals.
CREATE TABLE aulentis.studio_migrations (
 institution_id uuid NOT NULL, entity_id uuid NOT NULL,
 published_revision integer NOT NULL, previous_revision integer NOT NULL,
 operation text NOT NULL CHECK(operation IN ('migrate','rollback')),
 reverted_revision integer,
 record_count integer NOT NULL CHECK(record_count BETWEEN 0 AND 100),
 plan_hash text NOT NULL CHECK(plan_hash ~ '^[0-9a-f]{64}$'),
 actor_subject text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 transaction_id bigint NOT NULL DEFAULT txid_current(),
 PRIMARY KEY(institution_id,entity_id,published_revision),
 FOREIGN KEY(institution_id,entity_id,published_revision) REFERENCES aulentis.studio_versions(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,entity_id,previous_revision) REFERENCES aulentis.studio_versions(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,entity_id,reverted_revision) REFERENCES aulentis.studio_migrations(institution_id,entity_id,published_revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 CHECK(previous_revision<published_revision AND ((operation='rollback')=(reverted_revision IS NOT NULL)))
);
ALTER TABLE aulentis.studio_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.studio_migrations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.studio_migrations FROM PUBLIC;
CREATE POLICY migration_read ON aulentis.studio_migrations FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY migration_append ON aulentis.studio_migrations FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.studio_migrations TO aulentis_runtime;
GRANT INSERT(institution_id,entity_id,published_revision,previous_revision,operation,reverted_revision,record_count,plan_hash,actor_subject) ON aulentis.studio_migrations TO aulentis_runtime;
ALTER TABLE aulentis.studio_record_revisions ADD COLUMN migration_revision integer;
ALTER TABLE aulentis.studio_record_revisions ADD FOREIGN KEY(institution_id,entity_id,migration_revision) REFERENCES aulentis.studio_migrations(institution_id,entity_id,published_revision);
GRANT INSERT(migration_revision) ON aulentis.studio_record_revisions TO aulentis_runtime;
CREATE OR REPLACE FUNCTION aulentis.guard_studio_record() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE prev aulentis.studio_record_revisions%ROWTYPE; published integer; current_state text; actor_role text; actor_revision integer; grant_row aulentis.studio_grants%ROWTYPE; storage_bytes bigint; record_count bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO prev FROM aulentis.studio_record_revisions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND record_id=NEW.record_id ORDER BY revision DESC LIMIT 1;
 SELECT state INTO current_state FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id ORDER BY revision DESC LIMIT 1;
 SELECT max(revision) INTO published FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND state='published';
 SELECT role,revision INTO actor_role,actor_revision FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND active;
 IF actor_role IS DISTINCT FROM 'admin' THEN
   SELECT * INTO grant_row FROM aulentis.studio_grants WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND subject=NEW.actor_subject AND role=actor_role AND membership_revision=actor_revision;
   IF NOT FOUND OR NEW.deleted OR prev.revision IS NULL OR cardinality(grant_row.write_fields)=0 OR
      (grant_row.record_ids IS NOT NULL AND NOT NEW.record_id=ANY(grant_row.record_ids)) OR
      EXISTS (SELECT 1 FROM (SELECT jsonb_object_keys(NEW.values_json) AS k UNION SELECT jsonb_object_keys(prev.values_json)) keys
       WHERE NEW.values_json->k IS DISTINCT FROM prev.values_json->k AND NOT k=ANY(grant_row.write_fields))
   THEN RAISE EXCEPTION 'invalid delegated revision' USING ERRCODE='23514'; END IF;
 END IF;
 SELECT coalesce(sum(octet_length(values_json::text)),0), count(*) FILTER (WHERE revision=1)
 INTO storage_bytes, record_count FROM aulentis.studio_record_revisions WHERE institution_id=NEW.institution_id;
 IF NOT aulentis.studio_quota_allows(storage_bytes,record_count,octet_length(NEW.values_json::text),prev.revision IS NULL)
 THEN RAISE EXCEPTION 'studio quota exceeded' USING ERRCODE='P0605'; END IF;
 IF NEW.migration_revision IS NOT NULL AND (
   actor_role IS DISTINCT FROM 'admin' OR prev.revision IS NULL OR NEW.deleted OR NEW.schema_revision<>published OR NEW.migration_revision<>NEW.schema_revision OR
   NOT EXISTS (SELECT 1 FROM aulentis.studio_migrations m WHERE m.institution_id=NEW.institution_id AND m.entity_id=NEW.entity_id AND m.published_revision=NEW.migration_revision AND m.transaction_id=txid_current() AND m.actor_subject=NEW.actor_subject)
 ) THEN RAISE EXCEPTION 'invalid Studio migration revision' USING ERRCODE='23514'; END IF;
 IF NEW.revision<>coalesce(prev.revision,0)+1 OR prev.deleted OR
 actor_role IS NULL OR
 published IS NULL OR
 (prev.revision IS NULL AND (NEW.deleted OR NEW.schema_revision<>published)) OR
 (prev.revision IS NOT NULL AND NEW.schema_revision<>prev.schema_revision AND NEW.migration_revision IS NULL) OR
 (NOT NEW.deleted AND current_state='retired') OR
 (NEW.deleted AND NEW.values_json IS DISTINCT FROM prev.values_json)
 THEN RAISE EXCEPTION 'invalid Studio record revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION aulentis.guard_studio_migration() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NEW.transaction_id<>txid_current() OR
 NOT EXISTS (SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND active AND role='admin') OR
 NOT EXISTS (SELECT 1 FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND revision=NEW.published_revision AND state='published' AND actor_subject=NEW.actor_subject) OR
 NOT EXISTS (SELECT 1 FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND revision=NEW.previous_revision AND state='published') OR
 NEW.published_revision IS DISTINCT FROM (SELECT max(revision) FROM aulentis.studio_versions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id)
 THEN RAISE EXCEPTION 'invalid Studio migration receipt' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_studio_migration() FROM PUBLIC;
CREATE TRIGGER studio_migration_receipt BEFORE INSERT ON aulentis.studio_migrations FOR EACH ROW EXECUTE FUNCTION aulentis.guard_studio_migration();
-- A receipt cannot commit with incomplete batches or stale active records.
CREATE FUNCTION aulentis.verify_studio_migration_complete() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.record_count IS DISTINCT FROM (SELECT count(*)::integer FROM aulentis.studio_record_revisions WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id AND migration_revision=NEW.published_revision) OR
 EXISTS (SELECT 1 FROM (
  SELECT DISTINCT ON(record_id) schema_revision,deleted FROM aulentis.studio_record_revisions
  WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id ORDER BY record_id,revision DESC
 ) r WHERE NOT r.deleted AND r.schema_revision<>NEW.published_revision)
 THEN RAISE EXCEPTION 'incomplete Studio migration' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION aulentis.verify_studio_migration_complete() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER studio_migration_complete AFTER INSERT ON aulentis.studio_migrations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.verify_studio_migration_complete();
