-- F09.04 durable transactional action outbox. Only internal synthetic receipts.
CREATE TABLE aulentis.workflow_action_jobs (
 institution_id uuid NOT NULL, job_id uuid NOT NULL DEFAULT gen_random_uuid(), run_id uuid NOT NULL,
 run_revision integer NOT NULL, node_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('audit_marker','notification_requested')),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','leased','delivered','dead_letter','cancelled')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_token uuid, lease_until timestamptz,
 error_code text CHECK(error_code IN ('WORKER_RETRY','WORKER_EXHAUSTED','LEASE_EXHAUSTED','CANCELLED')),
 cancelled_by text, cancel_session_hash text, cancel_revision integer,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,job_id),
 UNIQUE(institution_id,run_id,job_id), UNIQUE(institution_id,run_id,run_revision), UNIQUE(institution_id,run_id,node_id),
 FOREIGN KEY(institution_id,run_id,run_revision) REFERENCES aulentis.workflow_run_transitions(institution_id,run_id,revision),
 FOREIGN KEY(institution_id,cancelled_by) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,cancel_session_hash) REFERENCES aulentis.sessions(institution_id,token_hash),
 CHECK((state='leased')=(lease_token IS NOT NULL)), CHECK((state='leased')=(lease_until IS NOT NULL)),
 CHECK((state='cancelled')=(cancelled_by IS NOT NULL)), CHECK((state='cancelled')=(cancel_session_hash IS NOT NULL)), CHECK((state='cancelled')=(cancel_revision IS NOT NULL)),
 CHECK(state<>'queued' OR attempts<3), CHECK(state<>'leased' OR attempts>=1)
);
CREATE INDEX workflow_action_queue_idx ON aulentis.workflow_action_jobs(institution_id,state,available_at,lease_until,created_at);
CREATE TABLE aulentis.workflow_action_effects (
 institution_id uuid NOT NULL, job_id uuid NOT NULL, run_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('audit_marker','notification_requested')),
 lease_token uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,job_id),
 FOREIGN KEY(institution_id,run_id,job_id) REFERENCES aulentis.workflow_action_jobs(institution_id,run_id,job_id)
);
CREATE TABLE aulentis.workflow_action_events (
 institution_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), job_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('queued','leased','delivered','dead_letter','cancelled')),
 attempts integer NOT NULL CHECK(attempts BETWEEN 0 AND 3), error_code text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,job_id) REFERENCES aulentis.workflow_action_jobs(institution_id,job_id)
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['workflow_action_jobs','workflow_action_effects','workflow_action_events'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON aulentis.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY action_read ON aulentis.%I FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant())',t);
  EXECUTE format('CREATE POLICY action_append ON aulentis.%I FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant())',t);
  EXECUTE format('GRANT SELECT ON aulentis.%I TO aulentis_runtime',t);
 END LOOP;
END $$;
CREATE POLICY action_update ON aulentis.workflow_action_jobs FOR UPDATE TO aulentis_runtime USING(institution_id=aulentis.current_tenant()) WITH CHECK(institution_id=aulentis.current_tenant());
GRANT INSERT(institution_id,run_id,run_revision,node_id,kind) ON aulentis.workflow_action_jobs TO aulentis_runtime;
GRANT UPDATE(state,attempts,available_at,lease_token,lease_until,error_code,cancelled_by,cancel_session_hash,cancel_revision) ON aulentis.workflow_action_jobs TO aulentis_runtime;
GRANT INSERT(institution_id,job_id,run_id,kind,lease_token) ON aulentis.workflow_action_effects TO aulentis_runtime;
GRANT INSERT(institution_id,job_id,state,attempts,error_code) ON aulentis.workflow_action_events TO aulentis_runtime;

ALTER TABLE aulentis.workflow_run_transitions ADD COLUMN action_job_id uuid;
ALTER TABLE aulentis.workflow_run_transitions ADD UNIQUE(institution_id,action_job_id);
ALTER TABLE aulentis.workflow_run_transitions ADD FOREIGN KEY(institution_id,run_id,action_job_id) REFERENCES aulentis.workflow_action_jobs(institution_id,run_id,job_id);
ALTER TABLE aulentis.workflow_run_transitions DROP CONSTRAINT workflow_run_transitions_state_check;
ALTER TABLE aulentis.workflow_run_transitions ADD CHECK(state IN ('waiting_task','waiting_action','completed','failed','cancelled'));
DO $$
DECLARE target text;
BEGIN
 SELECT conname INTO STRICT target FROM pg_constraint WHERE conrelid='aulentis.workflow_run_transitions'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%decision_id IS NULL%';
 EXECUTE format('ALTER TABLE aulentis.workflow_run_transitions DROP CONSTRAINT %I',target);
END $$;
ALTER TABLE aulentis.workflow_run_transitions ADD CHECK((revision=1 AND decision_id IS NULL AND action_job_id IS NULL) OR (revision>1 AND ((decision_id IS NULL)<>(action_job_id IS NULL))));
GRANT INSERT(action_job_id) ON aulentis.workflow_run_transitions TO aulentis_runtime;

CREATE OR REPLACE FUNCTION aulentis.guard_flow_task() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE r aulentis.workflow_runs%ROWTYPE; v aulentis.workflow_run_transitions%ROWTYPE; a jsonb; n jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO r FROM aulentis.workflow_runs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id;
 SELECT * INTO v FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id ORDER BY revision DESC LIMIT 1;
 SELECT x INTO n FROM aulentis.workflow_versions w CROSS JOIN LATERAL jsonb_array_elements(w.snapshot->'nodes') x WHERE w.institution_id=NEW.institution_id AND w.workflow_id=r.workflow_id AND w.revision=r.workflow_revision AND x->>'id'=NEW.node_id;
 a:=r.assignments->NEW.node_id;
 IF n->>'type' IS DISTINCT FROM NEW.kind OR a->>'subject' IS DISTINCT FROM NEW.assigned_subject OR a->>'role' IS DISTINCT FROM NEW.assigned_role OR (a->>'revision')::integer IS DISTINCT FROM NEW.assigned_revision
 OR NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.assigned_subject AND role=NEW.assigned_role AND active AND revision=NEW.assigned_revision)
 OR (v.revision IS NOT NULL AND NOT ((v.state='waiting_task' AND EXISTS(SELECT 1 FROM aulentis.workflow_decisions WHERE institution_id=NEW.institution_id AND task_id=v.task_id AND expected_revision=v.revision)) OR (v.state='waiting_action' AND EXISTS(SELECT 1 FROM aulentis.workflow_action_jobs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND run_revision=v.revision AND state='delivered'))))
 THEN RAISE EXCEPTION 'invalid workflow task' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION aulentis.guard_flow_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v aulentis.workflow_run_transitions%ROWTYPE; r aulentis.workflow_runs%ROWTYPE; n jsonb; j aulentis.workflow_action_jobs%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO r FROM aulentis.workflow_runs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id;
 SELECT * INTO v FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id ORDER BY revision DESC LIMIT 1;
 SELECT x INTO n FROM aulentis.workflow_versions w CROSS JOIN LATERAL jsonb_array_elements(w.snapshot->'nodes') x WHERE w.institution_id=NEW.institution_id AND w.workflow_id=r.workflow_id AND w.revision=r.workflow_revision AND x->>'id'=NEW.node_id;
 IF NEW.action_job_id IS NOT NULL THEN
  SELECT * INTO j FROM aulentis.workflow_action_jobs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND job_id=NEW.action_job_id;
 END IF;
 IF NEW.revision<>coalesce(v.revision,0)+1
 OR (v.revision IS NOT NULL AND (
   (v.state='waiting_task' AND NEW.action_job_id IS NULL AND EXISTS(SELECT 1 FROM aulentis.workflow_decisions WHERE institution_id=NEW.institution_id AND task_id=v.task_id AND decision_id=NEW.decision_id AND expected_revision=v.revision))
   OR (v.state='waiting_action' AND NEW.decision_id IS NULL AND j.run_revision=v.revision AND ((j.state='delivered' AND NEW.state<>'cancelled') OR (j.state='dead_letter' AND NEW.state='failed' AND NEW.error_code=j.error_code AND NEW.node_id=v.node_id) OR (j.state='cancelled' AND NEW.state='cancelled' AND NEW.node_id=v.node_id)))) IS NOT TRUE)
 OR (NEW.state='cancelled' AND j.state IS DISTINCT FROM 'cancelled')
 OR (NEW.state='waiting_task' AND NOT EXISTS(SELECT 1 FROM aulentis.workflow_tasks WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND task_id=NEW.task_id AND node_id=NEW.node_id))
 OR (NEW.state='waiting_action' AND n->>'type' IS DISTINCT FROM 'action')
 OR (NEW.state='completed' AND n->>'type' IS DISTINCT FROM 'end')
 THEN RAISE EXCEPTION 'invalid workflow transition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION aulentis.guard_workflow_action_job() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v aulentis.workflow_run_transitions%ROWTYPE; k text; now_at timestamptz:=clock_timestamp();
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO v FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id ORDER BY revision DESC LIMIT 1;
 IF v.state IS DISTINCT FROM 'waiting_action' OR v.revision IS DISTINCT FROM NEW.run_revision OR v.node_id IS DISTINCT FROM NEW.node_id
 THEN RAISE EXCEPTION 'stale action job' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT x->'config'->>'action' INTO k FROM aulentis.workflow_runs r JOIN aulentis.workflow_versions w ON w.institution_id=r.institution_id AND w.workflow_id=r.workflow_id AND w.revision=r.workflow_revision CROSS JOIN LATERAL jsonb_array_elements(w.snapshot->'nodes') x WHERE r.institution_id=NEW.institution_id AND r.run_id=NEW.run_id AND x->>'id'=NEW.node_id AND x->>'type'='action';
  IF k IS DISTINCT FROM NEW.kind OR NEW.state<>'queued' OR NEW.attempts<>0 OR NEW.error_code IS NOT NULL THEN RAISE EXCEPTION 'invalid queued action' USING ERRCODE='23514'; END IF;
 ELSE
  IF OLD.state IN ('delivered','dead_letter','cancelled') OR NEW.run_id<>OLD.run_id OR NEW.node_id<>OLD.node_id OR NEW.kind<>OLD.kind OR NEW.run_revision<>OLD.run_revision THEN RAISE EXCEPTION 'immutable action' USING ERRCODE='23514'; END IF;
  IF NEW.state='leased' THEN
   IF NOT ((OLD.state='queued' AND OLD.available_at<=now_at) OR (OLD.state='leased' AND OLD.lease_until<=now_at)) OR NEW.attempts<>OLD.attempts+1 OR NEW.lease_token IS NOT DISTINCT FROM OLD.lease_token OR NEW.lease_until<=now_at OR NEW.lease_until>now_at+interval '60 seconds' OR NEW.error_code IS NOT NULL THEN RAISE EXCEPTION 'invalid lease' USING ERRCODE='23514'; END IF;
  ELSIF NEW.attempts<>OLD.attempts THEN RAISE EXCEPTION 'invalid attempt count' USING ERRCODE='23514';
  ELSIF NEW.state='queued' THEN
   IF OLD.state<>'leased' OR OLD.lease_until<=now_at OR NEW.attempts>=3 OR NEW.error_code IS DISTINCT FROM 'WORKER_RETRY' OR NEW.available_at<=now_at OR NEW.available_at>now_at+interval '60 seconds' THEN RAISE EXCEPTION 'invalid retry' USING ERRCODE='23514'; END IF;
  ELSIF NEW.state='delivered' THEN
   IF OLD.state<>'leased' OR OLD.lease_until<=now_at OR NEW.error_code IS NOT NULL OR NOT EXISTS(SELECT 1 FROM aulentis.workflow_action_effects WHERE institution_id=NEW.institution_id AND job_id=NEW.job_id AND lease_token=OLD.lease_token) THEN RAISE EXCEPTION 'missing effect' USING ERRCODE='23514'; END IF;
  ELSIF NEW.state='dead_letter' THEN
   IF OLD.state<>'leased' OR OLD.attempts<>3 OR NEW.error_code IS DISTINCT FROM (CASE WHEN OLD.lease_until<=now_at THEN 'LEASE_EXHAUSTED' ELSE 'WORKER_EXHAUSTED' END) THEN RAISE EXCEPTION 'invalid dead letter' USING ERRCODE='23514'; END IF;
  ELSIF NEW.state='cancelled' THEN
   IF NOT aulentis.formula_actor(NEW.institution_id,NEW.cancelled_by,NEW.cancel_session_hash,NEW.cancel_revision) OR NEW.error_code IS DISTINCT FROM 'CANCELLED' OR EXISTS(SELECT 1 FROM aulentis.workflow_action_effects WHERE institution_id=NEW.institution_id AND job_id=NEW.job_id) THEN RAISE EXCEPTION 'invalid cancellation' USING ERRCODE='23514'; END IF;
  ELSE RAISE EXCEPTION 'invalid action state' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_action_guard BEFORE INSERT OR UPDATE ON aulentis.workflow_action_jobs FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_action_job();
CREATE FUNCTION aulentis.guard_workflow_action_effect() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT EXISTS(SELECT 1 FROM aulentis.workflow_action_jobs j WHERE j.institution_id=NEW.institution_id AND j.job_id=NEW.job_id AND j.run_id=NEW.run_id AND j.kind=NEW.kind AND j.state='leased' AND j.lease_token=NEW.lease_token AND j.lease_until>clock_timestamp()) THEN RAISE EXCEPTION 'stale effect lease' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_effect_guard BEFORE INSERT ON aulentis.workflow_action_effects FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_action_effect();
CREATE FUNCTION aulentis.enqueue_workflow_action() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.state='waiting_action' THEN
  INSERT INTO aulentis.workflow_action_jobs(institution_id,run_id,run_revision,node_id,kind)
  SELECT NEW.institution_id,NEW.run_id,NEW.revision,NEW.node_id,n->'config'->>'action' FROM aulentis.workflow_runs r JOIN aulentis.workflow_versions w ON w.institution_id=r.institution_id AND w.workflow_id=r.workflow_id AND w.revision=r.workflow_revision CROSS JOIN LATERAL jsonb_array_elements(w.snapshot->'nodes') n WHERE r.institution_id=NEW.institution_id AND r.run_id=NEW.run_id AND n->>'id'=NEW.node_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_enqueue AFTER INSERT ON aulentis.workflow_run_transitions FOR EACH ROW EXECUTE FUNCTION aulentis.enqueue_workflow_action();
CREATE FUNCTION aulentis.guard_workflow_action_event() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF pg_trigger_depth()<2 OR NOT EXISTS(SELECT 1 FROM aulentis.workflow_action_jobs WHERE institution_id=NEW.institution_id AND job_id=NEW.job_id AND state=NEW.state AND attempts=NEW.attempts AND error_code IS NOT DISTINCT FROM NEW.error_code) THEN
  RAISE EXCEPTION 'invalid action event' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_event_guard BEFORE INSERT ON aulentis.workflow_action_events FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_action_event();
CREATE FUNCTION aulentis.log_workflow_action() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO aulentis.workflow_action_events(institution_id,job_id,state,attempts,error_code) VALUES(NEW.institution_id,NEW.job_id,NEW.state,NEW.attempts,NEW.error_code);
 RETURN NEW;
END $$;
CREATE TRIGGER flow_action_log AFTER INSERT OR UPDATE ON aulentis.workflow_action_jobs FOR EACH ROW EXECUTE FUNCTION aulentis.log_workflow_action();
CREATE FUNCTION aulentis.require_action_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE j aulentis.workflow_action_jobs%ROWTYPE;
BEGIN
 SELECT * INTO j FROM aulentis.workflow_action_jobs WHERE institution_id=NEW.institution_id AND job_id=NEW.job_id;
 IF TG_TABLE_NAME='workflow_action_effects' AND j.state IS DISTINCT FROM 'delivered' THEN RAISE EXCEPTION 'effect requires delivery' USING ERRCODE='23514'; END IF;
 IF j.state IN ('delivered','dead_letter','cancelled') AND NOT EXISTS(SELECT 1 FROM aulentis.workflow_run_transitions WHERE institution_id=j.institution_id AND run_id=j.run_id AND action_job_id=j.job_id AND revision=j.run_revision+1) THEN RAISE EXCEPTION 'terminal action requires transition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER flow_action_requires_transition AFTER UPDATE ON aulentis.workflow_action_jobs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.require_action_transition();
CREATE CONSTRAINT TRIGGER flow_effect_requires_delivery AFTER INSERT ON aulentis.workflow_action_effects DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.require_action_transition();
-- Upgrade runs already waiting at an action; no replay of any completed history.
-- Migration executes as a NOBYPASSRLS owner. Temporary transaction-local policies
-- allow the controlled backfill and are removed before commit.
CREATE POLICY action_backfill ON aulentis.workflow_runs FOR SELECT TO aulentis_migrator USING(true);
CREATE POLICY action_backfill ON aulentis.workflow_versions FOR SELECT TO aulentis_migrator USING(true);
CREATE POLICY action_backfill ON aulentis.workflow_run_transitions FOR SELECT TO aulentis_migrator USING(true);
CREATE POLICY action_backfill ON aulentis.workflow_action_jobs TO aulentis_migrator USING(true) WITH CHECK(true);
CREATE POLICY action_backfill ON aulentis.workflow_action_events FOR INSERT TO aulentis_migrator WITH CHECK(true);
INSERT INTO aulentis.workflow_action_jobs(institution_id,run_id,run_revision,node_id,kind)
 SELECT v.institution_id,v.run_id,v.revision,v.node_id,n->'config'->>'action' FROM aulentis.workflow_run_transitions v JOIN aulentis.workflow_runs r USING(institution_id,run_id) JOIN aulentis.workflow_versions w ON w.institution_id=r.institution_id AND w.workflow_id=r.workflow_id AND w.revision=r.workflow_revision CROSS JOIN LATERAL jsonb_array_elements(w.snapshot->'nodes') n
 WHERE v.state='waiting_action' AND n->>'id'=v.node_id AND v.revision=(SELECT max(x.revision) FROM aulentis.workflow_run_transitions x WHERE x.institution_id=v.institution_id AND x.run_id=v.run_id);
DROP POLICY action_backfill ON aulentis.workflow_runs;
DROP POLICY action_backfill ON aulentis.workflow_versions;
DROP POLICY action_backfill ON aulentis.workflow_run_transitions;
DROP POLICY action_backfill ON aulentis.workflow_action_jobs;
DROP POLICY action_backfill ON aulentis.workflow_action_events;
REVOKE ALL ON FUNCTION aulentis.guard_workflow_action_job(),aulentis.guard_workflow_action_effect(),aulentis.enqueue_workflow_action(),aulentis.log_workflow_action(),aulentis.guard_workflow_action_event(),aulentis.require_action_transition() FROM PUBLIC;
