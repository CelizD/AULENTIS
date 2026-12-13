-- F09.03: explicit sandbox starts and authenticated human decisions only.
CREATE TABLE aulentis.workflow_runs (
 institution_id uuid NOT NULL, run_id uuid NOT NULL,
 workflow_id uuid NOT NULL, workflow_revision integer NOT NULL,
 trigger_id uuid NOT NULL, trigger_revision integer NOT NULL,
 requester_subject text NOT NULL, requester_revision integer NOT NULL,
 input jsonb NOT NULL CHECK(jsonb_typeof(input)='object' AND octet_length(input::text)<=56000),
 assignments jsonb NOT NULL CHECK(jsonb_typeof(assignments)='object' AND octet_length(assignments::text)<=12000),
 actor_subject text NOT NULL, session_hash text NOT NULL, membership_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,run_id),
 FOREIGN KEY(institution_id,workflow_id,workflow_revision) REFERENCES aulentis.workflow_versions(institution_id,workflow_id,revision),
 FOREIGN KEY(institution_id,workflow_id,trigger_id,trigger_revision) REFERENCES aulentis.workflow_trigger_versions(institution_id,workflow_id,trigger_id,revision),
 FOREIGN KEY(institution_id,requester_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash)
);
CREATE TABLE aulentis.workflow_tasks (
 institution_id uuid NOT NULL, task_id uuid NOT NULL, run_id uuid NOT NULL,
 node_id text NOT NULL CHECK(node_id ~ '^[a-z][a-z0-9_]{0,63}$'),
 kind text NOT NULL CHECK(kind IN ('task','approval')),
 assigned_subject text NOT NULL, assigned_role text NOT NULL CHECK(assigned_role IN ('admin','requester','reviewer')),
 assigned_revision integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,task_id),
 UNIQUE(institution_id,run_id,node_id),
 UNIQUE(institution_id,run_id,task_id),
 FOREIGN KEY(institution_id,run_id) REFERENCES aulentis.workflow_runs(institution_id,run_id),
 FOREIGN KEY(institution_id,assigned_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
CREATE TABLE aulentis.workflow_decisions (
 institution_id uuid NOT NULL, decision_id uuid NOT NULL, run_id uuid NOT NULL, task_id uuid NOT NULL,
 expected_revision integer NOT NULL CHECK(expected_revision BETWEEN 1 AND 30),
 outcome text NOT NULL CHECK(outcome IN ('approve','reject','complete')),
 actor_subject text NOT NULL, session_hash text NOT NULL, membership_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,decision_id),
 UNIQUE(institution_id,task_id),
 UNIQUE(institution_id,run_id,decision_id),
 FOREIGN KEY(institution_id,run_id,task_id) REFERENCES aulentis.workflow_tasks(institution_id,run_id,task_id),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash)
);
CREATE TABLE aulentis.workflow_run_transitions (
 institution_id uuid NOT NULL, run_id uuid NOT NULL, revision integer NOT NULL CHECK(revision BETWEEN 1 AND 31),
 state text NOT NULL CHECK(state IN ('waiting_task','waiting_action','completed','failed')),
 node_id text, task_id uuid, decision_id uuid, error_code text,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,run_id,revision),
 UNIQUE(institution_id,task_id), UNIQUE(institution_id,decision_id),
 FOREIGN KEY(institution_id,run_id) REFERENCES aulentis.workflow_runs(institution_id,run_id),
 FOREIGN KEY(institution_id,run_id,task_id) REFERENCES aulentis.workflow_tasks(institution_id,run_id,task_id),
 FOREIGN KEY(institution_id,run_id,decision_id) REFERENCES aulentis.workflow_decisions(institution_id,run_id,decision_id),
 CHECK((state='waiting_task')=(task_id IS NOT NULL)), CHECK((state='failed')=(error_code IS NOT NULL)),
 CHECK((revision=1)=(decision_id IS NULL))
);
CREATE INDEX workflow_task_inbox_idx ON aulentis.workflow_tasks(institution_id,assigned_subject,created_at DESC);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['workflow_runs','workflow_tasks','workflow_decisions','workflow_run_transitions'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON aulentis.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY flow_read ON aulentis.%I FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant())',t);
  EXECUTE format('CREATE POLICY flow_append ON aulentis.%I FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant())',t);
  EXECUTE format('GRANT SELECT ON aulentis.%I TO aulentis_runtime',t);
 END LOOP;
END $$;
GRANT INSERT(institution_id,run_id,workflow_id,workflow_revision,trigger_id,trigger_revision,requester_subject,requester_revision,input,assignments,actor_subject,session_hash,membership_revision) ON aulentis.workflow_runs TO aulentis_runtime;
GRANT INSERT(institution_id,task_id,run_id,node_id,kind,assigned_subject,assigned_role,assigned_revision) ON aulentis.workflow_tasks TO aulentis_runtime;
GRANT INSERT(institution_id,decision_id,run_id,task_id,expected_revision,outcome,actor_subject,session_hash,membership_revision) ON aulentis.workflow_decisions TO aulentis_runtime;
GRANT INSERT(institution_id,run_id,revision,state,node_id,task_id,decision_id,error_code) ON aulentis.workflow_run_transitions TO aulentis_runtime;
CREATE FUNCTION aulentis.flow_actor(t uuid,s text,h text,r integer,role_expected text) RETURNS boolean
 LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM aulentis.sessions x JOIN aulentis.memberships m USING(institution_id,subject)
 JOIN aulentis.institutions i ON i.id=m.institution_id WHERE x.institution_id=t AND x.subject=s AND x.token_hash=h AND x.mfa
 AND x.revoked_at IS NULL AND x.expires_at>now() AND i.active AND m.active AND m.role=role_expected AND m.revision=r)
$$;
REVOKE ALL ON FUNCTION aulentis.flow_actor(uuid,text,text,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.flow_actor(uuid,text,text,integer,text) TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_flow_run() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE w aulentis.workflow_versions%ROWTYPE; tr aulentis.workflow_trigger_versions%ROWTYPE; n jsonb; a jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO w FROM aulentis.workflow_versions WHERE institution_id=NEW.institution_id AND workflow_id=NEW.workflow_id AND revision=NEW.workflow_revision;
 SELECT * INTO tr FROM aulentis.workflow_trigger_versions WHERE institution_id=NEW.institution_id AND workflow_id=NEW.workflow_id AND trigger_id=NEW.trigger_id AND revision=NEW.trigger_revision;
 IF NOT aulentis.formula_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision)
 OR w.state IS DISTINCT FROM 'published' OR tr.workflow_revision IS DISTINCT FROM NEW.workflow_revision
 OR NOT aulentis.formula_schema_current(NEW.institution_id,w.entity_id,w.schema_revision)
 OR NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.requester_subject AND role='requester' AND active AND revision=NEW.requester_revision)
 OR (SELECT count(*) FROM aulentis.workflow_runs WHERE institution_id=NEW.institution_id)>=500
 THEN RAISE EXCEPTION 'invalid workflow run' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(NEW.assignments)) <> (SELECT count(*) FROM jsonb_array_elements(w.snapshot->'nodes') AS j(node) WHERE node->>'type' IN ('task','approval'))
 THEN RAISE EXCEPTION 'invalid workflow assignments' USING ERRCODE='23514'; END IF;
 FOR n IN SELECT value FROM jsonb_array_elements(w.snapshot->'nodes') WHERE value->>'type' IN ('task','approval') LOOP
  a:=NEW.assignments->(n->>'id');
  IF NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=a->>'subject' AND role=n->'config'->>'role' AND role=a->>'role' AND active AND revision=(a->>'revision')::integer)
   OR (a->>'role'='requester' AND a->>'subject' IS DISTINCT FROM NEW.requester_subject)
   OR (n->>'type'='approval' AND a->>'subject' IN (NEW.actor_subject,NEW.requester_subject))
  THEN RAISE EXCEPTION 'invalid workflow assignee' USING ERRCODE='23514'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_run_guard BEFORE INSERT ON aulentis.workflow_runs FOR EACH ROW EXECUTE FUNCTION aulentis.guard_flow_run();

CREATE FUNCTION aulentis.guard_flow_task() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE r aulentis.workflow_runs%ROWTYPE; v aulentis.workflow_run_transitions%ROWTYPE; a jsonb; n jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO r FROM aulentis.workflow_runs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id;
 SELECT * INTO v FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id ORDER BY revision DESC LIMIT 1;
 SELECT x INTO n FROM aulentis.workflow_versions w CROSS JOIN LATERAL jsonb_array_elements(w.snapshot->'nodes') x WHERE w.institution_id=NEW.institution_id AND w.workflow_id=r.workflow_id AND w.revision=r.workflow_revision AND x->>'id'=NEW.node_id;
 a:=r.assignments->NEW.node_id;
 IF n->>'type' IS DISTINCT FROM NEW.kind OR a->>'subject' IS DISTINCT FROM NEW.assigned_subject OR a->>'role' IS DISTINCT FROM NEW.assigned_role OR (a->>'revision')::integer IS DISTINCT FROM NEW.assigned_revision
 OR NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.assigned_subject AND role=NEW.assigned_role AND active AND revision=NEW.assigned_revision)
 OR (v.revision IS NOT NULL AND (v.state<>'waiting_task' OR NOT EXISTS(SELECT 1 FROM aulentis.workflow_decisions WHERE institution_id=NEW.institution_id AND task_id=v.task_id AND expected_revision=v.revision)))
 THEN RAISE EXCEPTION 'invalid workflow task' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_task_guard BEFORE INSERT ON aulentis.workflow_tasks FOR EACH ROW EXECUTE FUNCTION aulentis.guard_flow_task();

CREATE FUNCTION aulentis.guard_flow_decision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t aulentis.workflow_tasks%ROWTYPE; r aulentis.workflow_runs%ROWTYPE; v aulentis.workflow_run_transitions%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO t FROM aulentis.workflow_tasks WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND task_id=NEW.task_id;
 SELECT * INTO r FROM aulentis.workflow_runs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id;
 SELECT * INTO v FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id ORDER BY revision DESC LIMIT 1;
 IF t.assigned_subject IS DISTINCT FROM NEW.actor_subject OR t.assigned_revision IS DISTINCT FROM NEW.membership_revision
 OR NOT aulentis.flow_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision,t.assigned_role)
 OR v.state IS DISTINCT FROM 'waiting_task' OR v.task_id IS DISTINCT FROM NEW.task_id OR v.revision IS DISTINCT FROM NEW.expected_revision
 OR (t.kind='approval' AND (NEW.outcome NOT IN ('approve','reject') OR NEW.actor_subject IN (r.actor_subject,r.requester_subject)))
 OR (t.kind='task' AND NEW.outcome<>'complete')
 THEN RAISE EXCEPTION 'invalid workflow decision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_decision_guard BEFORE INSERT ON aulentis.workflow_decisions FOR EACH ROW EXECUTE FUNCTION aulentis.guard_flow_decision();

CREATE FUNCTION aulentis.guard_flow_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v aulentis.workflow_run_transitions%ROWTYPE; r aulentis.workflow_runs%ROWTYPE; n jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO r FROM aulentis.workflow_runs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id;
 SELECT * INTO v FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id ORDER BY revision DESC LIMIT 1;
 SELECT x INTO n FROM aulentis.workflow_versions w CROSS JOIN LATERAL jsonb_array_elements(w.snapshot->'nodes') x WHERE w.institution_id=NEW.institution_id AND w.workflow_id=r.workflow_id AND w.revision=r.workflow_revision AND x->>'id'=NEW.node_id;
 IF NEW.revision<>coalesce(v.revision,0)+1
 OR (v.revision IS NOT NULL AND (v.state<>'waiting_task' OR NOT EXISTS(SELECT 1 FROM aulentis.workflow_decisions WHERE institution_id=NEW.institution_id AND task_id=v.task_id AND decision_id=NEW.decision_id AND expected_revision=v.revision)))
 OR (NEW.state='waiting_task' AND NOT EXISTS(SELECT 1 FROM aulentis.workflow_tasks WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND task_id=NEW.task_id AND node_id=NEW.node_id))
 OR (NEW.state='waiting_action' AND n->>'type' IS DISTINCT FROM 'action')
 OR (NEW.state='completed' AND n->>'type' IS DISTINCT FROM 'end')
 THEN RAISE EXCEPTION 'invalid workflow transition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_transition_guard BEFORE INSERT ON aulentis.workflow_run_transitions FOR EACH ROW EXECUTE FUNCTION aulentis.guard_flow_transition();
-- No isolated run/task/decision can commit without its corresponding transition.
CREATE FUNCTION aulentis.require_flow_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='workflow_runs' THEN
  IF NOT EXISTS(SELECT 1 FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND revision=1)
  THEN RAISE EXCEPTION 'run needs initial transition' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='workflow_tasks' THEN
  IF NOT EXISTS(SELECT 1 FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND task_id=NEW.task_id)
  THEN RAISE EXCEPTION 'task needs transition' USING ERRCODE='23514'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND decision_id=NEW.decision_id AND revision=NEW.expected_revision+1)
  THEN RAISE EXCEPTION 'decision needs transition' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER flow_run_transition_required AFTER INSERT ON aulentis.workflow_runs DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.require_flow_transition();
CREATE CONSTRAINT TRIGGER flow_task_transition_required AFTER INSERT ON aulentis.workflow_tasks DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.require_flow_transition();
CREATE CONSTRAINT TRIGGER flow_decision_transition_required AFTER INSERT ON aulentis.workflow_decisions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION aulentis.require_flow_transition();
REVOKE ALL ON FUNCTION aulentis.guard_flow_run(),aulentis.guard_flow_task(),aulentis.guard_flow_decision(),aulentis.guard_flow_transition(),aulentis.require_flow_transition() FROM PUBLIC;
ALTER TABLE aulentis.security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE aulentis.security_events ADD CHECK(action IN ('login','logout','denied','invitation.created','invitation.accepted','membership.suspended','context.campus_changed','context.retired','operation.invalid','operation.conflict','studio.grant.changed','studio.export','formula.published','formula.queued','formula.viewed','workflow.draft_saved','workflow.published','workflow.trigger_registered','workflow.run_started','workflow.task_decided'));
