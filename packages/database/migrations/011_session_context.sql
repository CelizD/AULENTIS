-- F04.05: selection is session-local and is never an authorization grant.
ALTER TABLE aulentis.sessions ADD COLUMN campus_id uuid;
ALTER TABLE aulentis.sessions ADD FOREIGN KEY(institution_id,campus_id) REFERENCES aulentis.campuses(institution_id,id);
GRANT UPDATE(campus_id) ON aulentis.sessions TO aulentis_runtime;
ALTER TABLE aulentis.security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE aulentis.security_events ADD CHECK(action IN ('login','logout','denied','invitation.created','invitation.accepted','membership.suspended','context.campus_changed','context.retired'));
