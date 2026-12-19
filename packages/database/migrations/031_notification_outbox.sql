-- F10.03: transactional capture of new F09 events, no historic backfill.
CREATE TABLE aulentis.notification_outbox (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 event_type text NOT NULL CHECK(event_type IN ('workflow.task_pending','workflow.run_finished','workflow.notification_requested')),
 source_id uuid NOT NULL,
 scenario text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 planned_at timestamptz,
 plan_code text CHECK(plan_code IN ('PLANNED','NO_AUDIENCE','AMBIGUOUS_AUDIENCE')),
 CHECK((planned_at IS NULL)=(plan_code IS NULL)),
 PRIMARY KEY(institution_id,event_type,source_id),
 CHECK((event_type='workflow.task_pending' AND scenario IN ('task','approval')) OR
       (event_type='workflow.run_finished' AND scenario IN ('completed','failed','cancelled')) OR
       (event_type='workflow.notification_requested' AND scenario='requested'))
);
CREATE TABLE aulentis.notification_deliveries (
 institution_id uuid NOT NULL,
 delivery_id uuid NOT NULL DEFAULT gen_random_uuid(),
 event_type text NOT NULL,
 source_id uuid NOT NULL,
 subject text NOT NULL,
 membership_revision integer NOT NULL CHECK(membership_revision>0),
 preference_revision integer NOT NULL CHECK(preference_revision>=0),
 channel text NOT NULL CHECK(channel IN ('in_app','email')),
 locale text NOT NULL CHECK(locale IN ('es-MX','en-US')),
 template_revision integer NOT NULL CHECK(template_revision>=0),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','leased','delivered','suppressed','dead_letter')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 replay_count integer NOT NULL DEFAULT 0 CHECK(replay_count BETWEEN 0 AND 1),
 available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_token uuid, lease_until timestamptz,
 error_code text CHECK(error_code IN ('ADAPTER_RETRY','LEASE_EXHAUSTED','ADAPTER_EXHAUSTED','AUDIENCE_CHANGED','TEMPLATE_INVALID')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,delivery_id),
 UNIQUE(institution_id,event_type,source_id,subject,channel),
 FOREIGN KEY(institution_id,event_type,source_id) REFERENCES aulentis.notification_outbox(institution_id,event_type,source_id),
 FOREIGN KEY(institution_id,subject) REFERENCES aulentis.memberships(institution_id,subject),
 CHECK((state='leased')=(lease_token IS NOT NULL)),
 CHECK((state='leased')=(lease_until IS NOT NULL)),
 CHECK(state<>'queued' OR attempts<3),
 CHECK(state<>'leased' OR attempts>=1)
);
CREATE INDEX notification_queue_idx ON aulentis.notification_deliveries(institution_id,state,available_at,lease_until,created_at);
CREATE TABLE aulentis.notification_delivery_receipts (
 institution_id uuid NOT NULL, delivery_id uuid NOT NULL,
 lease_token uuid NOT NULL, content_hash text NOT NULL CHECK(content_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,delivery_id),
 FOREIGN KEY(institution_id,delivery_id) REFERENCES aulentis.notification_deliveries(institution_id,delivery_id)
);
CREATE TABLE aulentis.notification_delivery_events (
 institution_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), delivery_id uuid NOT NULL,
 state text NOT NULL, attempts integer NOT NULL, replay_count integer NOT NULL, error_code text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,delivery_id) REFERENCES aulentis.notification_deliveries(institution_id,delivery_id)
);
CREATE TABLE aulentis.notification_replays (
 institution_id uuid NOT NULL, delivery_id uuid NOT NULL, actor_subject text NOT NULL,
 session_hash text NOT NULL, membership_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,delivery_id),
 FOREIGN KEY(institution_id,delivery_id) REFERENCES aulentis.notification_deliveries(institution_id,delivery_id),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash)
);
CREATE TABLE aulentis.notification_circuits (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id), channel text NOT NULL CHECK(channel IN ('in_app','email')),
 failures integer NOT NULL CHECK(failures BETWEEN 0 AND 3), open_until timestamptz,
 PRIMARY KEY(institution_id,channel), CHECK((failures=3)=(open_until IS NOT NULL))
);
DO $$ DECLARE rel text; BEGIN
 FOREACH rel IN ARRAY ARRAY['notification_outbox','notification_deliveries','notification_delivery_receipts','notification_delivery_events','notification_replays','notification_circuits'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON aulentis.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY tenant_read ON aulentis.%I FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant())',rel);
  EXECUTE format('CREATE POLICY tenant_insert ON aulentis.%I FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant())',rel);
  EXECUTE format('GRANT SELECT ON aulentis.%I TO aulentis_runtime',rel);
 END LOOP;
 FOREACH rel IN ARRAY ARRAY['notification_outbox','notification_deliveries','notification_circuits'] LOOP
  EXECUTE format('CREATE POLICY tenant_update ON aulentis.%I FOR UPDATE TO aulentis_runtime USING(institution_id=aulentis.current_tenant()) WITH CHECK(institution_id=aulentis.current_tenant())',rel);
 END LOOP;
END $$;
GRANT INSERT(institution_id,event_type,source_id,scenario),UPDATE(planned_at,plan_code) ON aulentis.notification_outbox TO aulentis_runtime;
GRANT INSERT(institution_id,event_type,source_id,subject,membership_revision,preference_revision,channel,locale,template_revision),
 UPDATE(state,attempts,replay_count,available_at,lease_token,lease_until,error_code) ON aulentis.notification_deliveries TO aulentis_runtime;
GRANT INSERT(institution_id,delivery_id,lease_token,content_hash) ON aulentis.notification_delivery_receipts TO aulentis_runtime;
GRANT INSERT(institution_id,delivery_id,state,attempts,replay_count,error_code) ON aulentis.notification_delivery_events TO aulentis_runtime;
GRANT INSERT(institution_id,delivery_id,actor_subject,session_hash,membership_revision) ON aulentis.notification_replays TO aulentis_runtime;
GRANT INSERT(institution_id,channel,failures,open_until),UPDATE(failures,open_until) ON aulentis.notification_circuits TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_notification_outbox() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF TG_OP='INSERT' THEN
  IF pg_trigger_depth()<2 OR NEW.planned_at IS NOT NULL THEN RAISE EXCEPTION 'invalid outbox source' USING ERRCODE='23514'; END IF;
 ELSE
  IF OLD.planned_at IS NOT NULL OR NEW.planned_at IS NULL THEN RAISE EXCEPTION 'invalid plan transition' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_outbox_guard BEFORE INSERT OR UPDATE ON aulentis.notification_outbox FOR EACH ROW EXECUTE FUNCTION aulentis.guard_notification_outbox();
CREATE FUNCTION aulentis.capture_notification_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.state='waiting_task' THEN
  INSERT INTO aulentis.notification_outbox(institution_id,event_type,source_id,scenario)
  SELECT NEW.institution_id,'workflow.task_pending',NEW.task_id,t.kind FROM aulentis.workflow_tasks t WHERE t.institution_id=NEW.institution_id AND t.task_id=NEW.task_id
  ON CONFLICT DO NOTHING;
 ELSIF NEW.state IN ('completed','failed','cancelled') THEN
  INSERT INTO aulentis.notification_outbox(institution_id,event_type,source_id,scenario)
  VALUES(NEW.institution_id,'workflow.run_finished',NEW.run_id,NEW.state) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_capture_transition AFTER INSERT ON aulentis.workflow_run_transitions FOR EACH ROW EXECUTE FUNCTION aulentis.capture_notification_transition();
CREATE FUNCTION aulentis.capture_notification_effect() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.state<>'delivered' AND NEW.state='delivered' AND NEW.kind='notification_requested' THEN
  INSERT INTO aulentis.notification_outbox(institution_id,event_type,source_id,scenario)
  VALUES(NEW.institution_id,'workflow.notification_requested',NEW.job_id,'requested') ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_capture_effect AFTER UPDATE ON aulentis.workflow_action_jobs FOR EACH ROW EXECUTE FUNCTION aulentis.capture_notification_effect();
-- Shared database-level recipient guard for planning, receipts and replays.
CREATE FUNCTION aulentis.notification_recipient_allowed(t uuid,e text,s uuid,u text,mr integer,ch text,pr integer) RETURNS boolean
 LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM aulentis.memberships m WHERE m.institution_id=t AND m.subject=u AND m.active AND m.revision=mr AND (
  (e='workflow.task_pending' AND EXISTS(
    SELECT 1 FROM aulentis.workflow_tasks k JOIN aulentis.workflow_runs r USING(institution_id,run_id)
    JOIN LATERAL (SELECT state,task_id FROM aulentis.workflow_run_transitions v WHERE v.institution_id=k.institution_id AND v.run_id=k.run_id ORDER BY revision DESC LIMIT 1) v ON v.state='waiting_task' AND v.task_id=k.task_id
    WHERE k.institution_id=t AND k.task_id=s AND m.role=k.assigned_role
     AND (k.kind<>'approval' OR u NOT IN (r.actor_subject,r.requester_subject))
     AND aulentis.workflow_task_actor(t,k.task_id,u,m.role,mr)))
  OR (e='workflow.run_finished' AND m.role='requester' AND EXISTS(
    SELECT 1 FROM aulentis.workflow_runs r JOIN LATERAL (SELECT state FROM aulentis.workflow_run_transitions v WHERE v.institution_id=r.institution_id AND v.run_id=r.run_id ORDER BY revision DESC LIMIT 1) v ON v.state IN ('completed','failed','cancelled')
    WHERE r.institution_id=t AND r.run_id=s AND r.requester_subject=u AND r.requester_revision=mr))
  OR (e='workflow.notification_requested' AND m.role='requester' AND EXISTS(
    SELECT 1 FROM aulentis.workflow_action_effects f JOIN aulentis.workflow_action_jobs j USING(institution_id,run_id,job_id) JOIN aulentis.workflow_runs r USING(institution_id,run_id)
    WHERE f.institution_id=t AND f.job_id=s AND f.kind='notification_requested' AND j.kind='notification_requested' AND j.state='delivered' AND r.requester_subject=u AND r.requester_revision=mr))
 )) AND coalesce((SELECT p.enabled FROM aulentis.notification_preferences p WHERE p.institution_id=t AND p.subject=u AND p.event_type=e AND p.channel=ch ORDER BY p.revision DESC LIMIT 1),ch='in_app')
 AND coalesce((SELECT max(p.revision) FROM aulentis.notification_preferences p WHERE p.institution_id=t AND p.subject=u AND p.event_type=e AND p.channel=ch),0)=pr
$$;
REVOKE ALL ON FUNCTION aulentis.notification_recipient_allowed(uuid,text,uuid,text,integer,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aulentis.notification_recipient_allowed(uuid,text,uuid,text,integer,text,integer) TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_notification_receipt() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT EXISTS(SELECT 1 FROM aulentis.notification_deliveries d WHERE d.institution_id=NEW.institution_id AND d.delivery_id=NEW.delivery_id AND d.state='leased' AND d.lease_token=NEW.lease_token AND d.lease_until>clock_timestamp() AND aulentis.notification_recipient_allowed(d.institution_id,d.event_type,d.source_id,d.subject,d.membership_revision,d.channel,d.preference_revision))
 THEN RAISE EXCEPTION 'invalid notification receipt' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_receipt_guard BEFORE INSERT ON aulentis.notification_delivery_receipts FOR EACH ROW EXECUTE FUNCTION aulentis.guard_notification_receipt();
CREATE FUNCTION aulentis.guard_notification_replay() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT aulentis.flow_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision,'admin')
 OR NOT EXISTS(SELECT 1 FROM aulentis.notification_deliveries d WHERE d.institution_id=NEW.institution_id AND d.delivery_id=NEW.delivery_id AND d.state='dead_letter' AND d.replay_count=0 AND aulentis.notification_recipient_allowed(d.institution_id,d.event_type,d.source_id,d.subject,d.membership_revision,d.channel,d.preference_revision))
 THEN RAISE EXCEPTION 'invalid notification replay' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_replay_guard BEFORE INSERT ON aulentis.notification_replays FOR EACH ROW EXECUTE FUNCTION aulentis.guard_notification_replay();
CREATE FUNCTION aulentis.guard_notification_delivery() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF TG_OP='INSERT' THEN
  IF NOT EXISTS(SELECT 1 FROM aulentis.notification_outbox o WHERE o.institution_id=NEW.institution_id AND o.event_type=NEW.event_type AND o.source_id=NEW.source_id AND o.planned_at IS NULL)
  OR NOT aulentis.notification_recipient_allowed(NEW.institution_id,NEW.event_type,NEW.source_id,NEW.subject,NEW.membership_revision,NEW.channel,NEW.preference_revision)
  OR (NEW.template_revision>0 AND NOT EXISTS(SELECT 1 FROM aulentis.notification_templates t WHERE t.institution_id=NEW.institution_id AND t.event_type=NEW.event_type AND t.channel=NEW.channel AND t.locale=NEW.locale AND t.revision=NEW.template_revision))
  THEN RAISE EXCEPTION 'invalid notification plan' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state='dead_letter' AND NEW.state='queued' AND OLD.replay_count=0 AND NEW.replay_count=1 AND NEW.attempts=0 AND EXISTS(SELECT 1 FROM aulentis.notification_replays r WHERE r.institution_id=NEW.institution_id AND r.delivery_id=NEW.delivery_id) THEN RETURN NEW; END IF;
 IF NEW.replay_count<>OLD.replay_count THEN RAISE EXCEPTION 'invalid replay counter' USING ERRCODE='23514'; END IF;
 IF NEW.state='leased' AND NEW.error_code IS NULL AND NOT EXISTS(SELECT 1 FROM aulentis.notification_deliveries l WHERE l.institution_id=NEW.institution_id AND l.channel=NEW.channel AND l.delivery_id<>NEW.delivery_id AND l.state='leased' AND l.lease_until>clock_timestamp()) AND (OLD.state='queued' AND OLD.available_at<=clock_timestamp() OR OLD.state='leased' AND OLD.lease_until<=clock_timestamp())
 AND NEW.attempts=OLD.attempts+1 AND NEW.lease_until>clock_timestamp() AND NEW.lease_until<=clock_timestamp()+interval '60 seconds' AND NEW.lease_token IS DISTINCT FROM OLD.lease_token THEN RETURN NEW; END IF;
 IF OLD.state='leased' AND NEW.attempts=OLD.attempts THEN
  IF NEW.state='delivered' AND NEW.error_code IS NULL AND EXISTS(SELECT 1 FROM aulentis.notification_delivery_receipts r WHERE r.institution_id=NEW.institution_id AND r.delivery_id=NEW.delivery_id AND r.lease_token=OLD.lease_token) THEN RETURN NEW; END IF;
  IF ((NEW.state='queued' AND NEW.attempts<3 AND NEW.error_code='ADAPTER_RETRY' AND NEW.available_at>clock_timestamp()) OR (NEW.state='suppressed' AND NEW.error_code='AUDIENCE_CHANGED') OR (NEW.state='dead_letter' AND (NEW.error_code='TEMPLATE_INVALID' OR (NEW.attempts=3 AND NEW.error_code='ADAPTER_EXHAUSTED') OR (NEW.attempts=3 AND NEW.error_code='LEASE_EXHAUSTED' AND OLD.lease_until<=clock_timestamp())))) AND NOT EXISTS(SELECT 1 FROM aulentis.notification_delivery_receipts r WHERE r.institution_id=NEW.institution_id AND r.delivery_id=NEW.delivery_id) THEN RETURN NEW; END IF;
 END IF;
 RAISE EXCEPTION 'invalid notification transition' USING ERRCODE='23514';
END $$;
CREATE TRIGGER notification_delivery_guard BEFORE INSERT OR UPDATE ON aulentis.notification_deliveries FOR EACH ROW EXECUTE FUNCTION aulentis.guard_notification_delivery();
CREATE FUNCTION aulentis.log_notification_delivery() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO aulentis.notification_delivery_events(institution_id,delivery_id,state,attempts,replay_count,error_code)
 VALUES(NEW.institution_id,NEW.delivery_id,NEW.state,NEW.attempts,NEW.replay_count,NEW.error_code);
 RETURN NEW;
END $$;
CREATE FUNCTION aulentis.guard_notification_delivery_event() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF pg_trigger_depth()<2 THEN RAISE EXCEPTION 'invalid notification history' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_delivery_event_guard BEFORE INSERT ON aulentis.notification_delivery_events FOR EACH ROW EXECUTE FUNCTION aulentis.guard_notification_delivery_event();
CREATE TRIGGER notification_delivery_log AFTER INSERT OR UPDATE ON aulentis.notification_deliveries FOR EACH ROW EXECUTE FUNCTION aulentis.log_notification_delivery();
REVOKE ALL ON FUNCTION aulentis.guard_notification_outbox(),aulentis.capture_notification_transition(),aulentis.capture_notification_effect(),aulentis.guard_notification_receipt(),aulentis.guard_notification_replay(),aulentis.guard_notification_delivery(),aulentis.log_notification_delivery(),aulentis.guard_notification_delivery_event() FROM PUBLIC;
