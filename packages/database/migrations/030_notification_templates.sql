-- F10.02: tenant-scoped immutable notification template revisions. No real delivery.
CREATE TABLE aulentis.notification_templates (
 institution_id uuid NOT NULL,
 event_type text NOT NULL CHECK(event_type IN ('workflow.task_pending','workflow.run_finished','workflow.notification_requested')),
 channel text NOT NULL CHECK(channel IN ('in_app','email')),
 locale text NOT NULL CHECK(locale IN ('es-MX','en-US')),
 revision integer NOT NULL CHECK(revision>0),
 subject text NOT NULL CHECK(char_length(subject) BETWEEN 1 AND 120),
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 1200),
 actor_subject text NOT NULL,
 membership_revision integer NOT NULL,
 session_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,event_type,channel,locale,revision),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash)
);
ALTER TABLE aulentis.notification_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.notification_templates FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.notification_templates FROM PUBLIC;
CREATE POLICY notification_template_read ON aulentis.notification_templates FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY notification_template_append ON aulentis.notification_templates FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.notification_templates TO aulentis_runtime;
GRANT INSERT(institution_id,event_type,channel,locale,revision,subject,body,actor_subject,membership_revision,session_hash) ON aulentis.notification_templates TO aulentis_runtime;

CREATE FUNCTION aulentis.guard_notification_template() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE previous integer; content text; stripped text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80403));
 IF NOT aulentis.flow_actor(NEW.institution_id,NEW.actor_subject,NEW.session_hash,NEW.membership_revision,'admin')
 THEN RAISE EXCEPTION 'invalid notification template actor' USING ERRCODE='23514'; END IF;
 IF NEW.subject ~ '[[:cntrl:]]' OR replace(NEW.body,chr(10),'') ~ '[[:cntrl:]]'
 THEN RAISE EXCEPTION 'invalid notification template controls' USING ERRCODE='23514'; END IF;
 FOREACH content IN ARRAY ARRAY[NEW.subject,NEW.body] LOOP
   IF content !~ '[^[:space:]]' OR content ~ '[<>]' OR content ~* '([a-z][a-z0-9+.-]*://|(https?|mailto|javascript|data):|www[.]|//|[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,})'
   THEN RAISE EXCEPTION 'invalid notification template text' USING ERRCODE='23514'; END IF;
   IF NEW.event_type='workflow.task_pending' THEN
     stripped := regexp_replace(content,'[{][{](event_label|task_kind)[}][}]','','g');
   ELSIF NEW.event_type='workflow.run_finished' THEN
     stripped := regexp_replace(content,'[{][{](event_label|run_status)[}][}]','','g');
   ELSE
     stripped := replace(content,'{{event_label}}','');
   END IF;
   IF stripped ~ '[{}]' THEN RAISE EXCEPTION 'invalid notification template variable' USING ERRCODE='23514'; END IF;
 END LOOP;
 SELECT coalesce(max(revision),0) INTO previous FROM aulentis.notification_templates WHERE institution_id=NEW.institution_id AND event_type=NEW.event_type AND channel=NEW.channel AND locale=NEW.locale;
 IF NEW.revision::bigint<>previous::bigint+1 THEN RAISE EXCEPTION 'invalid notification template revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_template_guard BEFORE INSERT ON aulentis.notification_templates FOR EACH ROW EXECUTE FUNCTION aulentis.guard_notification_template();
REVOKE ALL ON FUNCTION aulentis.guard_notification_template() FROM PUBLIC;
