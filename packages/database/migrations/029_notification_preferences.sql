-- F10.01: append-only self-service preferences for closed workflow event catalogue.
-- No contact addresses, payloads, delivery attempts or mandatory overrides.
CREATE TABLE aulentis.notification_preferences (
 institution_id uuid NOT NULL,
 subject text NOT NULL,
 event_type text NOT NULL CHECK(event_type IN ('workflow.task_pending','workflow.run_finished','workflow.notification_requested')),
 channel text NOT NULL CHECK(channel IN ('in_app','email')),
 revision integer NOT NULL CHECK(revision>0),
 enabled boolean NOT NULL,
 membership_revision integer NOT NULL,
 session_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(institution_id,subject,event_type,channel,revision),
 FOREIGN KEY(institution_id,subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,session_hash) REFERENCES aulentis.sessions(institution_id,token_hash)
);
ALTER TABLE aulentis.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.notification_preferences FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.notification_preferences FROM PUBLIC;
CREATE POLICY notification_pref_read ON aulentis.notification_preferences FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY notification_pref_append ON aulentis.notification_preferences FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.notification_preferences TO aulentis_runtime;
GRANT INSERT(institution_id,subject,event_type,channel,revision,enabled,membership_revision,session_hash) ON aulentis.notification_preferences TO aulentis_runtime;

CREATE FUNCTION aulentis.guard_notification_preference() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE member_role text; previous integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT role INTO member_role FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.subject AND active AND revision=NEW.membership_revision;
 IF member_role IS NULL OR member_role NOT IN ('admin','requester','reviewer')
 OR NOT aulentis.flow_actor(NEW.institution_id,NEW.subject,NEW.session_hash,NEW.membership_revision,member_role)
 THEN RAISE EXCEPTION 'invalid notification preference actor' USING ERRCODE='23514'; END IF;
 SELECT coalesce(max(revision),0) INTO previous FROM aulentis.notification_preferences WHERE institution_id=NEW.institution_id AND subject=NEW.subject AND event_type=NEW.event_type AND channel=NEW.channel;
 IF NEW.revision::bigint<>previous::bigint+1 THEN RAISE EXCEPTION 'invalid notification preference revision' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_pref_guard BEFORE INSERT ON aulentis.notification_preferences FOR EACH ROW EXECUTE FUNCTION aulentis.guard_notification_preference();
REVOKE ALL ON FUNCTION aulentis.guard_notification_preference() FROM PUBLIC;
