-- Explicit delegated grants; tenant RLS remains the database isolation boundary.
CREATE TABLE aulentis.studio_grants (
 institution_id uuid NOT NULL, entity_id uuid NOT NULL, subject text NOT NULL,
 membership_revision integer NOT NULL CHECK(membership_revision>=1),
 role text NOT NULL CHECK(role IN ('designer','reviewer','requester','auditor')),
 record_ids uuid[] CHECK(cardinality(record_ids)<=1000),
 read_fields text[] NOT NULL CHECK(cardinality(read_fields)<=40),
 write_fields text[] NOT NULL CHECK(cardinality(write_fields)<=40 AND write_fields <@ read_fields),
 can_export boolean NOT NULL DEFAULT false,
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 10000),
 PRIMARY KEY(institution_id,entity_id,subject),
 FOREIGN KEY(institution_id,subject) REFERENCES aulentis.memberships(institution_id,subject),
 CHECK(role IN ('designer','requester') OR cardinality(write_fields)=0)
);
ALTER TABLE aulentis.studio_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.studio_grants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.studio_grants FROM PUBLIC;
CREATE POLICY studio_grant_read ON aulentis.studio_grants FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY studio_grant_insert ON aulentis.studio_grants FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
CREATE POLICY studio_grant_update ON aulentis.studio_grants FOR UPDATE TO aulentis_runtime USING(institution_id=aulentis.current_tenant()) WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT, INSERT, UPDATE ON aulentis.studio_grants TO aulentis_runtime;
ALTER TABLE aulentis.security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE aulentis.security_events ADD CHECK(action IN ('login','logout','denied','invitation.created','invitation.accepted','membership.suspended','context.campus_changed','context.retired','operation.invalid','operation.conflict','studio.grant.changed','studio.export'));
CREATE FUNCTION aulentis.studio_quota_allows(storage_bytes bigint, record_count bigint, new_bytes integer, new_record boolean) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT storage_bytes + new_bytes <= 67108864 AND (NOT new_record OR record_count < 10000)
$$;
REVOKE ALL ON FUNCTION aulentis.studio_quota_allows(bigint,bigint,integer,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.studio_quota_allows(bigint,bigint,integer,boolean) TO aulentis_runtime;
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
 IF NEW.revision<>coalesce(prev.revision,0)+1 OR prev.deleted OR
 actor_role IS NULL OR
 published IS NULL OR
 (prev.revision IS NULL AND (NEW.deleted OR NEW.schema_revision<>published)) OR
 (prev.revision IS NOT NULL AND NEW.schema_revision<>prev.schema_revision) OR
 (NOT NEW.deleted AND current_state='retired') OR
 (NEW.deleted AND NEW.values_json IS DISTINCT FROM prev.values_json)
 THEN RAISE EXCEPTION 'invalid Studio record revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
