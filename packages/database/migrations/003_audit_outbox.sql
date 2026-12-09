CREATE TABLE aulentis.audit_events (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 actor_subject text NOT NULL,
 action text NOT NULL CHECK(action IN ('record.updated')),
 target_id uuid NOT NULL, correlation_id uuid NOT NULL,
 at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject),
 FOREIGN KEY(institution_id,target_id) REFERENCES aulentis.records(institution_id,id)
);
CREATE INDEX audit_time_idx ON aulentis.audit_events(institution_id,at);
CREATE TABLE aulentis.outbox (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 operation_id uuid NOT NULL, record_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision > 0),
 event_type text NOT NULL CHECK(event_type IN ('record.updated')),
 created_at timestamptz NOT NULL DEFAULT now(),
 delivered_at timestamptz,
 PRIMARY KEY(institution_id,id), UNIQUE(institution_id,operation_id),
 UNIQUE(institution_id,record_id,revision,event_type),
 FOREIGN KEY(institution_id,record_id) REFERENCES aulentis.records(institution_id,id)
);
CREATE INDEX outbox_pending_idx ON aulentis.outbox(institution_id,created_at) WHERE delivered_at IS NULL;
