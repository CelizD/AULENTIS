-- Immutable formula publication and per-record calculation history; never modifies Studio records.
CREATE TABLE aulentis.formula_publications (
 institution_id uuid NOT NULL, entity_id uuid NOT NULL,
 graph_revision integer NOT NULL CHECK(graph_revision BETWEEN 1 AND 100),
 schema_revision integer NOT NULL,
 definitions jsonb NOT NULL CHECK(jsonb_typeof(definitions)='array' AND jsonb_array_length(definitions)<=40 AND octet_length(definitions::text)<=160000),
 actor_subject text NOT NULL, session_hash text NOT NULL, membership_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,entity_id,graph_revision),
 UNIQUE(institution_id,entity_id,graph_revision,schema_revision),
 FOREIGN KEY(institution_id,entity_id,schema_revision) REFERENCES aulentis.studio_versions(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash)
);
CREATE TABLE aulentis.formula_jobs (
 institution_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), entity_id uuid NOT NULL,
 graph_revision integer NOT NULL, schema_revision integer NOT NULL,
 actor_subject text NOT NULL, session_hash text NOT NULL, membership_revision integer NOT NULL,
 idempotency_key uuid NOT NULL, request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 row_count integer NOT NULL CHECK(row_count BETWEEN 1 AND 100),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','completed','failed')),
 error_code text CHECK(error_code IN ('STALE_AUTHORIZATION','STALE_SCHEMA')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id),
 UNIQUE(institution_id,actor_subject,idempotency_key),
 UNIQUE(institution_id,id,entity_id,graph_revision,schema_revision),
 FOREIGN KEY(institution_id,entity_id,graph_revision,schema_revision) REFERENCES aulentis.formula_publications(institution_id,entity_id,graph_revision,schema_revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash),
 CHECK((state='failed')=(error_code IS NOT NULL))
);
CREATE INDEX formula_queue_idx ON aulentis.formula_jobs(institution_id,state,created_at,id);
CREATE TABLE aulentis.formula_job_items (
 institution_id uuid NOT NULL, job_id uuid NOT NULL, entity_id uuid NOT NULL,
 graph_revision integer NOT NULL, schema_revision integer NOT NULL, record_id uuid NOT NULL, record_revision integer NOT NULL,
 PRIMARY KEY(institution_id,job_id,record_id),
 UNIQUE(institution_id,job_id,entity_id,graph_revision,schema_revision,record_id,record_revision),
 FOREIGN KEY(institution_id,job_id,entity_id,graph_revision,schema_revision) REFERENCES aulentis.formula_jobs(institution_id,id,entity_id,graph_revision,schema_revision),
 FOREIGN KEY(institution_id,entity_id,record_id,record_revision) REFERENCES aulentis.studio_record_revisions(institution_id,entity_id,record_id,revision)
);
CREATE TABLE aulentis.formula_results (
 institution_id uuid NOT NULL, job_id uuid NOT NULL, entity_id uuid NOT NULL,
 graph_revision integer NOT NULL, schema_revision integer NOT NULL, record_id uuid NOT NULL, record_revision integer NOT NULL,
 state text NOT NULL CHECK(state IN ('calculated','error')),
 result jsonb CHECK(jsonb_typeof(result)='object' AND octet_length(result::text)<=524288),
 error_code text CHECK(error_code IN ('FORMULA_ERROR','DESTINATION_INVALID','STALE_RECORD','RESULT_LIMIT')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,job_id,record_id),
 FOREIGN KEY(institution_id,job_id,entity_id,graph_revision,schema_revision,record_id,record_revision)
  REFERENCES aulentis.formula_job_items(institution_id,job_id,entity_id,graph_revision,schema_revision,record_id,record_revision),
 CHECK((state='calculated' AND result IS NOT NULL AND error_code IS NULL)
 OR (state='error' AND result IS NULL AND error_code IS NOT NULL))
);
CREATE INDEX formula_result_history_idx ON aulentis.formula_results(institution_id,entity_id,record_id,schema_revision,graph_revision DESC,record_revision DESC,created_at DESC);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['formula_publications','formula_jobs','formula_job_items','formula_results'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON aulentis.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY tenant_read ON aulentis.%I FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant())',t);
  EXECUTE format('CREATE POLICY tenant_insert ON aulentis.%I FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant())',t);
  EXECUTE format('GRANT SELECT ON aulentis.%I TO aulentis_runtime',t);
 END LOOP;
END $$;
CREATE POLICY formula_job_update ON aulentis.formula_jobs FOR UPDATE TO aulentis_runtime USING(institution_id=aulentis.current_tenant()) WITH CHECK(institution_id=aulentis.current_tenant());
GRANT INSERT(institution_id,entity_id,graph_revision,schema_revision,definitions,actor_subject,session_hash,membership_revision) ON aulentis.formula_publications TO aulentis_runtime;
GRANT INSERT(institution_id,entity_id,graph_revision,schema_revision,actor_subject,session_hash,membership_revision,idempotency_key,request_hash,row_count) ON aulentis.formula_jobs TO aulentis_runtime;
GRANT UPDATE(state,error_code) ON aulentis.formula_jobs TO aulentis_runtime;
GRANT INSERT(institution_id,job_id,entity_id,graph_revision,schema_revision,record_id,record_revision) ON aulentis.formula_job_items TO aulentis_runtime;
GRANT INSERT(institution_id,job_id,entity_id,graph_revision,schema_revision,record_id,record_revision,state,result,error_code) ON aulentis.formula_results TO aulentis_runtime;
CREATE FUNCTION aulentis.formula_actor(tenant uuid, subject_id text, session_id text, member_revision integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM aulentis.sessions s JOIN aulentis.memberships m USING(institution_id,subject)
 JOIN aulentis.institutions i ON i.id=m.institution_id WHERE s.institution_id=tenant AND s.subject=subject_id
 AND s.token_hash=session_id AND s.mfa AND s.revoked_at IS NULL AND s.expires_at>now() AND i.active AND m.active
 AND m.role='admin' AND m.revision=member_revision)
$$;
CREATE FUNCTION aulentis.formula_schema_current(tenant uuid, entity uuid, rev integer) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT coalesce((SELECT state<>'retired' FROM aulentis.studio_versions WHERE institution_id=tenant AND entity_id=entity ORDER BY revision DESC LIMIT 1),false)
 AND rev IS NOT DISTINCT FROM (SELECT max(revision) FROM aulentis.studio_versions WHERE institution_id=tenant AND entity_id=entity AND state='published')
$$;
REVOKE ALL ON FUNCTION aulentis.formula_actor(uuid,text,text,integer),aulentis.formula_schema_current(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.formula_actor(uuid,text,text,integer),aulentis.formula_schema_current(uuid,uuid,integer) TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_formula_history() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE j aulentis.formula_jobs%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF TG_TABLE_NAME='formula_publications' THEN
  IF NOT aulentis.formula_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision)
   OR NOT aulentis.formula_schema_current(NEW.institution_id,NEW.entity_id,NEW.schema_revision)
   OR NEW.graph_revision<>(SELECT coalesce(max(graph_revision),0)+1 FROM aulentis.formula_publications WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id)
   OR (SELECT count(*) FROM aulentis.formula_publications WHERE institution_id=NEW.institution_id)>=1000
  THEN RAISE EXCEPTION 'invalid formula publication' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='formula_jobs' THEN
  IF TG_OP='INSERT' THEN
   IF NOT aulentis.formula_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision)
   OR NOT aulentis.formula_schema_current(NEW.institution_id,NEW.entity_id,NEW.schema_revision)
   OR NEW.graph_revision IS DISTINCT FROM (SELECT max(graph_revision) FROM aulentis.formula_publications WHERE institution_id=NEW.institution_id AND entity_id=NEW.entity_id)
   OR (SELECT count(*) FROM aulentis.formula_jobs WHERE institution_id=NEW.institution_id)>=1000
   OR (SELECT coalesce(sum(row_count),0) FROM aulentis.formula_jobs WHERE institution_id=NEW.institution_id)+NEW.row_count>1000
   OR (SELECT count(*) FROM aulentis.formula_jobs WHERE institution_id=NEW.institution_id AND state='queued')>=10
   THEN RAISE EXCEPTION 'invalid formula job' USING ERRCODE='23514'; END IF;
  ELSIF OLD.state<>'queued' OR NEW.state NOT IN ('completed','failed') OR
   (NEW.state='completed' AND OLD.row_count<>(SELECT count(*) FROM aulentis.formula_results WHERE institution_id=OLD.institution_id AND job_id=OLD.id))
  THEN RAISE EXCEPTION 'invalid formula job transition' USING ERRCODE='23514'; END IF;
 ELSE
  SELECT * INTO j FROM aulentis.formula_jobs WHERE institution_id=NEW.institution_id AND id=NEW.job_id;
  IF j.state IS DISTINCT FROM 'queued' OR NOT aulentis.formula_actor(j.institution_id,j.actor_subject,j.session_hash,j.membership_revision)
   OR NOT aulentis.formula_schema_current(j.institution_id,j.entity_id,j.schema_revision)
  THEN RAISE EXCEPTION 'invalid formula work' USING ERRCODE='23514'; END IF;
  IF TG_TABLE_NAME='formula_job_items' AND (
    (SELECT count(*) FROM aulentis.formula_job_items WHERE institution_id=NEW.institution_id AND job_id=NEW.job_id)>=j.row_count
    OR NOT EXISTS(SELECT 1 FROM aulentis.studio_record_revisions r WHERE r.institution_id=NEW.institution_id AND r.entity_id=NEW.entity_id AND r.record_id=NEW.record_id AND r.revision=NEW.record_revision AND r.schema_revision=NEW.schema_revision AND NOT r.deleted
    AND r.revision=(SELECT max(revision) FROM aulentis.studio_record_revisions WHERE institution_id=r.institution_id AND entity_id=r.entity_id AND record_id=r.record_id))
   ) THEN RAISE EXCEPTION 'invalid formula item' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_formula_history() FROM PUBLIC;
CREATE TRIGGER formula_publication_guard BEFORE INSERT ON aulentis.formula_publications FOR EACH ROW EXECUTE FUNCTION aulentis.guard_formula_history();
CREATE TRIGGER formula_job_guard BEFORE INSERT OR UPDATE ON aulentis.formula_jobs FOR EACH ROW EXECUTE FUNCTION aulentis.guard_formula_history();
CREATE TRIGGER formula_item_guard BEFORE INSERT ON aulentis.formula_job_items FOR EACH ROW EXECUTE FUNCTION aulentis.guard_formula_history();
CREATE TRIGGER formula_result_guard BEFORE INSERT ON aulentis.formula_results FOR EACH ROW EXECUTE FUNCTION aulentis.guard_formula_history();
ALTER TABLE aulentis.security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE aulentis.security_events ADD CHECK(action IN ('login','logout','denied','invitation.created','invitation.accepted','membership.suspended','context.campus_changed','context.retired','operation.invalid','operation.conflict','studio.grant.changed','studio.export','formula.published','formula.queued','formula.viewed'));
CREATE FUNCTION aulentis.check_formula_job_items() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.row_count<>(SELECT count(*) FROM aulentis.formula_job_items WHERE institution_id=NEW.institution_id AND job_id=NEW.id)
 THEN RAISE EXCEPTION 'incomplete formula job' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION aulentis.check_formula_job_items() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER formula_job_items_complete AFTER INSERT ON aulentis.formula_jobs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.check_formula_job_items();
