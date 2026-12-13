-- Bounded synthetic export queue. Requests retain references, not source values or search terms.
CREATE TABLE aulentis.export_jobs (
 institution_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 entity_id uuid NOT NULL,
 schema_revision integer NOT NULL,
 actor_subject text NOT NULL,
 session_hash text NOT NULL CHECK(session_hash ~ '^[0-9a-f]{64}$'),
 membership_revision integer NOT NULL CHECK(membership_revision>0),
 grant_revision integer CHECK(grant_revision>0),
 idempotency_key uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 format text NOT NULL CHECK(format IN ('csv','xlsx')),
 locale text NOT NULL CHECK(locale IN ('es-MX','en-US')),
 fields text[] NOT NULL CHECK(cardinality(fields) BETWEEN 1 AND 40),
 record_refs jsonb NOT NULL CHECK(jsonb_typeof(record_refs)='array' AND jsonb_array_length(record_refs)<=100 AND octet_length(record_refs::text)<=15000),
 row_count integer NOT NULL CHECK(row_count BETWEEN 0 AND 100 AND row_count=jsonb_array_length(record_refs)),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','ready','failed','expired')),
 error_code text CHECK(error_code IN ('STALE_EXPORT','EXPORT_LIMIT','GENERATION_FAILED')),
 artifact bytea,
 artifact_hash text,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '15 minutes'),
 PRIMARY KEY(institution_id,id),
 UNIQUE(institution_id,actor_subject,idempotency_key),
 FOREIGN KEY(institution_id,entity_id,schema_revision) REFERENCES aulentis.studio_versions(institution_id,entity_id,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash),
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '15 minutes'),
 CHECK((state='ready' AND artifact IS NOT NULL AND octet_length(artifact) BETWEEN 1 AND 2097152 AND artifact_hash IS NOT NULL AND artifact_hash=encode(sha256(artifact),'hex') AND error_code IS NULL)
 OR (state='failed' AND artifact IS NULL AND artifact_hash IS NULL AND error_code IS NOT NULL)
 OR (state IN ('queued','expired') AND artifact IS NULL AND artifact_hash IS NULL AND error_code IS NULL))
);
CREATE INDEX export_queue_idx ON aulentis.export_jobs(institution_id,state,created_at,id);
CREATE TABLE aulentis.export_downloads (
 institution_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 job_id uuid NOT NULL,
 actor_subject text NOT NULL,
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,job_id) REFERENCES aulentis.export_jobs(institution_id,id),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
ALTER TABLE aulentis.export_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.export_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE aulentis.export_downloads ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.export_downloads FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.export_jobs,aulentis.export_downloads FROM PUBLIC;
CREATE POLICY export_job_read ON aulentis.export_jobs FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY export_job_insert ON aulentis.export_jobs FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
CREATE POLICY export_job_update ON aulentis.export_jobs FOR UPDATE TO aulentis_runtime USING(institution_id=aulentis.current_tenant()) WITH CHECK(institution_id=aulentis.current_tenant());
CREATE POLICY export_download_read ON aulentis.export_downloads FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY export_download_insert ON aulentis.export_downloads FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.export_jobs,aulentis.export_downloads TO aulentis_runtime;
GRANT INSERT(institution_id,entity_id,schema_revision,actor_subject,session_hash,membership_revision,grant_revision,idempotency_key,request_hash,format,locale,fields,record_refs,row_count) ON aulentis.export_jobs TO aulentis_runtime;
GRANT UPDATE(state,error_code,artifact,artifact_hash) ON aulentis.export_jobs TO aulentis_runtime;
GRANT INSERT(institution_id,job_id,actor_subject,request_id) ON aulentis.export_downloads TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_export_job() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF TG_OP='INSERT' THEN
  IF NOT EXISTS(SELECT 1 FROM aulentis.sessions s JOIN aulentis.memberships m USING(institution_id,subject) JOIN aulentis.institutions i ON i.id=s.institution_id
   WHERE s.institution_id=NEW.institution_id AND s.token_hash=NEW.session_hash AND s.subject=NEW.actor_subject AND s.mfa AND s.revoked_at IS NULL AND s.expires_at>now() AND m.active AND i.active AND m.revision=NEW.membership_revision AND
   ((m.role='admin' AND NEW.grant_revision IS NULL) OR EXISTS(SELECT 1 FROM aulentis.studio_grants g WHERE g.institution_id=m.institution_id AND g.subject=m.subject AND g.entity_id=NEW.entity_id AND g.role=m.role AND g.membership_revision=m.revision AND g.revision=NEW.grant_revision AND g.can_export AND NEW.fields<@g.read_fields)))
  OR NOT EXISTS(SELECT 1 FROM aulentis.studio_versions v WHERE v.institution_id=NEW.institution_id AND v.entity_id=NEW.entity_id AND v.revision=NEW.schema_revision AND v.state='published')
  THEN RAISE EXCEPTION 'invalid export authorization' USING ERRCODE='23514'; END IF;
  IF (SELECT count(*) FROM aulentis.export_jobs WHERE institution_id=NEW.institution_id)>=1000 OR
     (SELECT count(*) FROM aulentis.export_jobs WHERE institution_id=NEW.institution_id AND state IN ('queued','ready') AND expires_at>now())>=10
  THEN RAISE EXCEPTION 'export quota' USING ERRCODE='P0706'; END IF;
 ELSE
  IF NOT ((OLD.state='queued' AND NEW.state IN ('ready','failed') AND OLD.expires_at>now())
   OR (OLD.state IN ('queued','ready','failed') AND NEW.state='expired' AND OLD.expires_at<=now()))
  THEN RAISE EXCEPTION 'invalid export transition' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_export_job() FROM PUBLIC;
CREATE TRIGGER export_job_guard BEFORE INSERT OR UPDATE ON aulentis.export_jobs FOR EACH ROW EXECUTE FUNCTION aulentis.guard_export_job();
CREATE FUNCTION aulentis.guard_export_download() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT EXISTS(SELECT 1 FROM aulentis.export_jobs j JOIN aulentis.sessions s ON s.institution_id=j.institution_id AND s.token_hash=j.session_hash
  JOIN aulentis.memberships m ON m.institution_id=j.institution_id AND m.subject=j.actor_subject
  JOIN aulentis.institutions i ON i.id=j.institution_id
  WHERE j.institution_id=NEW.institution_id AND j.id=NEW.job_id AND j.actor_subject=NEW.actor_subject AND j.state='ready' AND j.expires_at>now()
  AND s.subject=j.actor_subject AND s.mfa AND s.revoked_at IS NULL AND s.expires_at>now() AND i.active AND m.active AND m.revision=j.membership_revision
  AND ((m.role='admin' AND j.grant_revision IS NULL) OR EXISTS(SELECT 1 FROM aulentis.studio_grants g WHERE g.institution_id=m.institution_id AND g.subject=m.subject AND g.entity_id=j.entity_id AND g.role=m.role AND g.membership_revision=m.revision AND g.revision=j.grant_revision AND g.can_export AND j.fields<@g.read_fields)))
  THEN RAISE EXCEPTION 'invalid export download' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM aulentis.export_downloads WHERE institution_id=NEW.institution_id AND job_id=NEW.job_id)>=20
  THEN RAISE EXCEPTION 'download quota' USING ERRCODE='P0706'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_export_download() FROM PUBLIC;
CREATE TRIGGER export_download_guard BEFORE INSERT ON aulentis.export_downloads FOR EACH ROW EXECUTE FUNCTION aulentis.guard_export_download();
