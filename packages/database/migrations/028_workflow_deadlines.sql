-- F09.05: immutable SLA policies, task deadline snapshots, scoped delegation and once-only expiry.
CREATE TABLE aulentis.workflow_sla_policies (
 institution_id uuid NOT NULL, workflow_id uuid NOT NULL, workflow_revision integer NOT NULL,
 node_id text NOT NULL, revision integer NOT NULL CHECK(revision BETWEEN 1 AND 30),
 calendar text NOT NULL CHECK(calendar IN ('continuous','weekdays_utc')),
 sla_seconds integer NOT NULL CHECK(sla_seconds BETWEEN 1 AND 604800),
 escalation_subject text, escalation_revision integer,
 actor_subject text NOT NULL, session_hash text NOT NULL, membership_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,workflow_id,workflow_revision,node_id,revision),
 FOREIGN KEY(institution_id,workflow_id,workflow_revision) REFERENCES aulentis.workflow_versions(institution_id,workflow_id,revision),
 FOREIGN KEY(institution_id,escalation_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash),
 CHECK((escalation_subject IS NULL)=(escalation_revision IS NULL))
);
CREATE TABLE aulentis.workflow_task_deadlines (
 institution_id uuid NOT NULL, task_id uuid NOT NULL, run_id uuid NOT NULL,
 workflow_id uuid NOT NULL, workflow_revision integer NOT NULL, node_id text NOT NULL, policy_revision integer NOT NULL,
 due_at timestamptz NOT NULL,
 PRIMARY KEY(institution_id,task_id),
 FOREIGN KEY(institution_id,run_id,task_id) REFERENCES aulentis.workflow_tasks(institution_id,run_id,task_id),
 FOREIGN KEY(institution_id,workflow_id,workflow_revision,node_id,policy_revision) REFERENCES aulentis.workflow_sla_policies(institution_id,workflow_id,workflow_revision,node_id,revision)
);
CREATE INDEX workflow_deadline_due_idx ON aulentis.workflow_task_deadlines(institution_id,due_at);
CREATE TABLE aulentis.workflow_task_delegations (
 institution_id uuid NOT NULL, delegation_id uuid NOT NULL, task_id uuid NOT NULL, run_id uuid NOT NULL,
 expected_revision integer NOT NULL, delegate_subject text NOT NULL, delegate_revision integer NOT NULL,
 duration_seconds integer NOT NULL CHECK(duration_seconds BETWEEN 1 AND 604800),
 starts_at timestamptz NOT NULL DEFAULT clock_timestamp(), ends_at timestamptz NOT NULL,
 actor_subject text NOT NULL, session_hash text NOT NULL, membership_revision integer NOT NULL,
 PRIMARY KEY(institution_id,delegation_id),
 FOREIGN KEY(institution_id,run_id,task_id) REFERENCES aulentis.workflow_tasks(institution_id,run_id,task_id),
 FOREIGN KEY(institution_id,delegate_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash),
 CHECK(ends_at>starts_at)
);
CREATE INDEX workflow_delegation_task_idx ON aulentis.workflow_task_delegations(institution_id,task_id,ends_at);
CREATE TABLE aulentis.workflow_delegation_revocations (
 institution_id uuid NOT NULL, delegation_id uuid NOT NULL, actor_subject text NOT NULL, session_hash text NOT NULL, membership_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,delegation_id),
 FOREIGN KEY(institution_id,delegation_id) REFERENCES aulentis.workflow_task_delegations(institution_id,delegation_id),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash)
);
CREATE TABLE aulentis.workflow_task_expirations (
 institution_id uuid NOT NULL, task_id uuid NOT NULL, run_id uuid NOT NULL, expected_revision integer NOT NULL,
 outcome text NOT NULL CHECK(outcome IN ('expired','escalated')),
 escalation_subject text, escalation_revision integer,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,task_id),
 UNIQUE(institution_id,run_id,task_id),
 FOREIGN KEY(institution_id,run_id,task_id) REFERENCES aulentis.workflow_tasks(institution_id,run_id,task_id),
 FOREIGN KEY(institution_id,task_id) REFERENCES aulentis.workflow_task_deadlines(institution_id,task_id),
 FOREIGN KEY(institution_id,escalation_subject) REFERENCES aulentis.memberships(institution_id,subject),
 CHECK((outcome='escalated')=(escalation_subject IS NOT NULL)), CHECK((outcome='escalated')=(escalation_revision IS NOT NULL))
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['workflow_sla_policies','workflow_task_deadlines','workflow_task_delegations','workflow_delegation_revocations','workflow_task_expirations'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON aulentis.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY deadline_read ON aulentis.%I FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant())',t);
  EXECUTE format('CREATE POLICY deadline_append ON aulentis.%I FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant())',t);
  EXECUTE format('GRANT SELECT ON aulentis.%I TO aulentis_runtime',t);
 END LOOP;
END $$;
GRANT INSERT(institution_id,workflow_id,workflow_revision,node_id,revision,calendar,sla_seconds,escalation_subject,escalation_revision,actor_subject,session_hash,membership_revision) ON aulentis.workflow_sla_policies TO aulentis_runtime;
GRANT INSERT(institution_id,task_id,run_id,workflow_id,workflow_revision,node_id,policy_revision,due_at) ON aulentis.workflow_task_deadlines TO aulentis_runtime;
GRANT INSERT(institution_id,delegation_id,task_id,run_id,expected_revision,delegate_subject,delegate_revision,duration_seconds,actor_subject,session_hash,membership_revision) ON aulentis.workflow_task_delegations TO aulentis_runtime;
GRANT INSERT(institution_id,delegation_id,actor_subject,session_hash,membership_revision) ON aulentis.workflow_delegation_revocations TO aulentis_runtime;
GRANT INSERT(institution_id,task_id,run_id,expected_revision) ON aulentis.workflow_task_expirations TO aulentis_runtime;

-- Calendar is deliberately UTC: weekdays are full UTC days, weekends excluded.
CREATE FUNCTION aulentis.workflow_due_at(start_at timestamptz, seconds integer, calendar text) RETURNS timestamptz
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE cursor_at timestamp:=start_at AT TIME ZONE 'UTC'; end_day timestamp; left_seconds numeric:=seconds; capacity numeric;
BEGIN
 IF seconds NOT BETWEEN 1 AND 604800 OR calendar NOT IN ('continuous','weekdays_utc') OR seconds IS NULL OR calendar IS NULL OR start_at IS NULL THEN RAISE EXCEPTION 'invalid SLA calendar' USING ERRCODE='23514'; END IF;
 IF calendar='continuous' THEN RETURN start_at+seconds*interval '1 second'; END IF;
 LOOP
  end_day:=date_trunc('day',cursor_at)+interval '1 day';
  IF extract(isodow FROM cursor_at)<6 THEN
   capacity:=extract(epoch FROM end_day-cursor_at);
   IF left_seconds<=capacity THEN RETURN (cursor_at+left_seconds*interval '1 second') AT TIME ZONE 'UTC'; END IF;
   left_seconds:=left_seconds-capacity;
  END IF;
  cursor_at:=end_day;
 END LOOP;
END $$;
CREATE FUNCTION aulentis.guard_workflow_sla() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE n jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT x INTO n FROM aulentis.workflow_versions w CROSS JOIN LATERAL jsonb_array_elements(w.snapshot->'nodes') x WHERE w.institution_id=NEW.institution_id AND w.workflow_id=NEW.workflow_id AND w.revision=NEW.workflow_revision AND w.state='published' AND x->>'id'=NEW.node_id AND x->>'type' IN ('task','approval');
 IF n IS NULL OR NOT aulentis.formula_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision)
 OR NEW.revision<>coalesce((SELECT max(revision) FROM aulentis.workflow_sla_policies WHERE institution_id=NEW.institution_id AND workflow_id=NEW.workflow_id AND workflow_revision=NEW.workflow_revision AND node_id=NEW.node_id),0)+1
 OR (NEW.escalation_subject IS NOT NULL AND (n->'config'->>'role'='requester' OR NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.escalation_subject AND revision=NEW.escalation_revision AND role=n->'config'->>'role' AND active)))
 THEN RAISE EXCEPTION 'invalid SLA policy' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_sla_guard BEFORE INSERT ON aulentis.workflow_sla_policies FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_sla();
CREATE FUNCTION aulentis.guard_workflow_deadline() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF pg_trigger_depth()<2 THEN RAISE EXCEPTION 'deadline must derive from task' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_deadline_guard BEFORE INSERT ON aulentis.workflow_task_deadlines FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_deadline();
CREATE FUNCTION aulentis.pin_workflow_deadline() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p aulentis.workflow_sla_policies%ROWTYPE;
BEGIN
 SELECT pol.* INTO p FROM aulentis.workflow_runs r JOIN aulentis.workflow_sla_policies pol USING(institution_id,workflow_id,workflow_revision)
 WHERE r.institution_id=NEW.institution_id AND r.run_id=NEW.run_id AND pol.node_id=NEW.node_id ORDER BY pol.revision DESC LIMIT 1;
 IF FOUND THEN
  INSERT INTO aulentis.workflow_task_deadlines(institution_id,task_id,run_id,workflow_id,workflow_revision,node_id,policy_revision,due_at)
  VALUES(NEW.institution_id,NEW.task_id,NEW.run_id,p.workflow_id,p.workflow_revision,p.node_id,p.revision,aulentis.workflow_due_at(clock_timestamp(),p.sla_seconds,p.calendar));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_deadline_pin AFTER INSERT ON aulentis.workflow_tasks FOR EACH ROW EXECUTE FUNCTION aulentis.pin_workflow_deadline();

CREATE FUNCTION aulentis.guard_workflow_delegation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t aulentis.workflow_tasks%ROWTYPE; r aulentis.workflow_runs%ROWTYPE; v aulentis.workflow_run_transitions%ROWTYPE; due timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO t FROM aulentis.workflow_tasks WHERE institution_id=NEW.institution_id AND task_id=NEW.task_id AND run_id=NEW.run_id;
 SELECT * INTO r FROM aulentis.workflow_runs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id;
 SELECT * INTO v FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id ORDER BY revision DESC LIMIT 1;
 SELECT due_at INTO due FROM aulentis.workflow_task_deadlines WHERE institution_id=NEW.institution_id AND task_id=NEW.task_id;
 NEW.starts_at:=clock_timestamp(); NEW.ends_at:=NEW.starts_at+NEW.duration_seconds*interval '1 second';
 IF NOT aulentis.formula_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision)
 OR v.state IS DISTINCT FROM 'waiting_task' OR v.task_id IS DISTINCT FROM NEW.task_id OR v.revision IS DISTINCT FROM NEW.expected_revision
 OR t.assigned_role='requester' OR NEW.delegate_subject=t.assigned_subject
 OR (t.kind='approval' AND NEW.delegate_subject IN (r.actor_subject,r.requester_subject))
 OR (due IS NOT NULL AND NEW.ends_at>due)
 OR NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.delegate_subject AND role=t.assigned_role AND revision=NEW.delegate_revision AND active)
 OR NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=t.assigned_subject AND role=t.assigned_role AND revision=t.assigned_revision AND active)
 OR EXISTS(SELECT 1 FROM aulentis.workflow_task_expirations WHERE institution_id=NEW.institution_id AND task_id=NEW.task_id)
 OR EXISTS(SELECT 1 FROM aulentis.workflow_task_delegations d WHERE d.institution_id=NEW.institution_id AND d.task_id=NEW.task_id AND d.ends_at>NEW.starts_at AND NOT EXISTS(SELECT 1 FROM aulentis.workflow_delegation_revocations x WHERE x.institution_id=d.institution_id AND x.delegation_id=d.delegation_id))
 THEN RAISE EXCEPTION 'invalid delegation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_delegation_guard BEFORE INSERT ON aulentis.workflow_task_delegations FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_delegation();
CREATE FUNCTION aulentis.guard_workflow_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT aulentis.formula_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision)
 OR NOT EXISTS(SELECT 1 FROM aulentis.workflow_task_delegations d WHERE d.institution_id=NEW.institution_id AND d.delegation_id=NEW.delegation_id)
 THEN RAISE EXCEPTION 'invalid delegation revocation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_revocation_guard BEFORE INSERT ON aulentis.workflow_delegation_revocations FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_revocation();

-- The same resolution is used for inbox reads and for the decision guard. No alternate authorization path.
CREATE FUNCTION aulentis.workflow_task_actor(tenant uuid, task uuid, subject_id text, role_id text, member_revision integer) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT EXISTS(
 SELECT 1 FROM aulentis.workflow_tasks t
 LEFT JOIN aulentis.workflow_task_deadlines l USING(institution_id,task_id)
 LEFT JOIN aulentis.workflow_task_expirations e USING(institution_id,task_id)
 LEFT JOIN LATERAL (SELECT d.delegate_subject,d.delegate_revision FROM aulentis.workflow_task_delegations d
  WHERE d.institution_id=t.institution_id AND d.task_id=t.task_id AND d.starts_at<=clock_timestamp() AND d.ends_at>clock_timestamp()
  AND NOT EXISTS(SELECT 1 FROM aulentis.workflow_delegation_revocations x WHERE x.institution_id=d.institution_id AND x.delegation_id=d.delegation_id)
  ORDER BY d.starts_at DESC LIMIT 1) d ON true
 WHERE t.institution_id=tenant AND t.task_id=task AND t.assigned_role=role_id
 AND EXISTS(SELECT 1 FROM aulentis.memberships m WHERE m.institution_id=tenant AND m.subject=subject_id AND m.role=role_id AND m.revision=member_revision AND m.active)
 AND ((e.outcome='escalated' AND e.escalation_subject=subject_id AND e.escalation_revision=member_revision)
 OR (e.task_id IS NULL AND (l.task_id IS NULL OR l.due_at>clock_timestamp())
 AND ((d.delegate_subject IS NULL AND t.assigned_subject=subject_id AND t.assigned_revision=member_revision)
 OR (d.delegate_subject=subject_id AND d.delegate_revision=member_revision AND EXISTS(SELECT 1 FROM aulentis.memberships m WHERE m.institution_id=tenant AND m.subject=t.assigned_subject AND m.role=t.assigned_role AND m.revision=t.assigned_revision AND m.active)))))
 )
$$;
CREATE OR REPLACE FUNCTION aulentis.guard_flow_decision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t aulentis.workflow_tasks%ROWTYPE; r aulentis.workflow_runs%ROWTYPE; v aulentis.workflow_run_transitions%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO t FROM aulentis.workflow_tasks WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND task_id=NEW.task_id;
 SELECT * INTO r FROM aulentis.workflow_runs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id;
 SELECT * INTO v FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id ORDER BY revision DESC LIMIT 1;
 IF NOT aulentis.workflow_task_actor(NEW.institution_id,NEW.task_id,NEW.actor_subject,t.assigned_role,NEW.membership_revision)
 OR NOT aulentis.flow_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision,t.assigned_role)
 OR v.state IS DISTINCT FROM 'waiting_task' OR v.task_id IS DISTINCT FROM NEW.task_id OR v.revision IS DISTINCT FROM NEW.expected_revision
 OR (t.kind='approval' AND (NEW.outcome NOT IN ('approve','reject') OR NEW.actor_subject IN (r.actor_subject,r.requester_subject)))
 OR (t.kind='task' AND NEW.outcome<>'complete')
 THEN RAISE EXCEPTION 'invalid workflow decision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

-- Once-only expiry, in the same serialized tenant transaction as human decisions.
CREATE FUNCTION aulentis.guard_workflow_expiration() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE t aulentis.workflow_tasks%ROWTYPE; r aulentis.workflow_runs%ROWTYPE; v aulentis.workflow_run_transitions%ROWTYPE; l aulentis.workflow_task_deadlines%ROWTYPE; p aulentis.workflow_sla_policies%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT * INTO t FROM aulentis.workflow_tasks WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND task_id=NEW.task_id;
 SELECT * INTO r FROM aulentis.workflow_runs WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id;
 SELECT * INTO v FROM aulentis.workflow_run_transitions WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id ORDER BY revision DESC LIMIT 1;
 SELECT * INTO l FROM aulentis.workflow_task_deadlines WHERE institution_id=NEW.institution_id AND task_id=NEW.task_id;
 IF l.due_at IS NULL OR l.due_at>clock_timestamp() OR v.state IS DISTINCT FROM 'waiting_task' OR v.task_id IS DISTINCT FROM NEW.task_id OR v.revision IS DISTINCT FROM NEW.expected_revision OR NOT EXISTS(SELECT 1 FROM aulentis.institutions WHERE id=NEW.institution_id AND active)
 THEN RAISE EXCEPTION 'invalid task expiration' USING ERRCODE='23514'; END IF;
 SELECT * INTO p FROM aulentis.workflow_sla_policies WHERE institution_id=l.institution_id AND workflow_id=l.workflow_id AND workflow_revision=l.workflow_revision AND node_id=l.node_id AND revision=l.policy_revision;
 NEW.outcome:='expired'; NEW.escalation_subject:=NULL; NEW.escalation_revision:=NULL;
 IF p.escalation_subject IS NOT NULL AND p.escalation_subject<>t.assigned_subject AND t.assigned_role<>'requester'
 AND (t.kind<>'approval' OR p.escalation_subject NOT IN (r.actor_subject,r.requester_subject))
 AND EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=p.escalation_subject AND role=t.assigned_role AND revision=p.escalation_revision AND active)
 THEN NEW.outcome:='escalated'; NEW.escalation_subject:=p.escalation_subject; NEW.escalation_revision:=p.escalation_revision; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_expiration_guard BEFORE INSERT ON aulentis.workflow_task_expirations FOR EACH ROW EXECUTE FUNCTION aulentis.guard_workflow_expiration();
ALTER TABLE aulentis.workflow_run_transitions ADD COLUMN deadline_task_id uuid;
ALTER TABLE aulentis.workflow_run_transitions ADD UNIQUE(institution_id,deadline_task_id);
ALTER TABLE aulentis.workflow_run_transitions ADD FOREIGN KEY(institution_id,run_id,deadline_task_id) REFERENCES aulentis.workflow_task_expirations(institution_id,run_id,task_id);
DO $$ DECLARE target text; BEGIN
 SELECT conname INTO STRICT target FROM pg_constraint WHERE conrelid='aulentis.workflow_run_transitions'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%decision_id IS NULL%';
 EXECUTE format('ALTER TABLE aulentis.workflow_run_transitions DROP CONSTRAINT %I',target);
END $$;
ALTER TABLE aulentis.workflow_run_transitions ADD CHECK((revision=1 AND num_nonnulls(decision_id,action_job_id,deadline_task_id)=0) OR (revision>1 AND num_nonnulls(decision_id,action_job_id,deadline_task_id)=1));
GRANT INSERT(deadline_task_id) ON aulentis.workflow_run_transitions TO aulentis_runtime;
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
   OR (v.state='waiting_task' AND NEW.deadline_task_id=v.task_id AND NEW.state='failed' AND NEW.node_id=v.node_id AND NEW.error_code='DEADLINE_EXPIRED' AND EXISTS(SELECT 1 FROM aulentis.workflow_task_expirations WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND task_id=v.task_id AND expected_revision=v.revision AND outcome='expired'))
   OR (v.state='waiting_action' AND NEW.decision_id IS NULL AND j.run_revision=v.revision AND ((j.state='delivered' AND NEW.state<>'cancelled') OR (j.state='dead_letter' AND NEW.state='failed' AND NEW.error_code=j.error_code AND NEW.node_id=v.node_id) OR (j.state='cancelled' AND NEW.state='cancelled' AND NEW.node_id=v.node_id)))) IS NOT TRUE)
 OR (NEW.deadline_task_id IS NOT NULL AND (v.state IS DISTINCT FROM 'waiting_task' OR NEW.state IS DISTINCT FROM 'failed'))
 OR (NEW.state='cancelled' AND j.state IS DISTINCT FROM 'cancelled')
 OR (NEW.state='waiting_task' AND NOT EXISTS(SELECT 1 FROM aulentis.workflow_tasks WHERE institution_id=NEW.institution_id AND run_id=NEW.run_id AND task_id=NEW.task_id AND node_id=NEW.node_id))
 OR (NEW.state='waiting_action' AND n->>'type' IS DISTINCT FROM 'action')
 OR (NEW.state='completed' AND n->>'type' IS DISTINCT FROM 'end')
 THEN RAISE EXCEPTION 'invalid workflow transition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION aulentis.complete_workflow_expiration() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.outcome='expired' THEN
  INSERT INTO aulentis.workflow_run_transitions(institution_id,run_id,revision,state,node_id,error_code,deadline_task_id)
  SELECT NEW.institution_id,NEW.run_id,NEW.expected_revision+1,'failed',node_id,'DEADLINE_EXPIRED',NEW.task_id FROM aulentis.workflow_tasks WHERE institution_id=NEW.institution_id AND task_id=NEW.task_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER flow_expiration_complete AFTER INSERT ON aulentis.workflow_task_expirations FOR EACH ROW EXECUTE FUNCTION aulentis.complete_workflow_expiration();
REVOKE ALL ON FUNCTION aulentis.workflow_due_at(timestamptz,integer,text),aulentis.workflow_task_actor(uuid,uuid,text,text,integer),aulentis.guard_workflow_sla(),aulentis.guard_workflow_deadline(),aulentis.pin_workflow_deadline(),aulentis.guard_workflow_delegation(),aulentis.guard_workflow_revocation(),aulentis.guard_workflow_expiration(),aulentis.complete_workflow_expiration() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.workflow_due_at(timestamptz,integer,text),aulentis.workflow_task_actor(uuid,uuid,text,text,integer) TO aulentis_runtime;
