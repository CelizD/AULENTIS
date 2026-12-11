-- Sandbox inspection receipts only: uploaded bytes are never persisted.
CREATE TABLE aulentis.import_receipts (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 format text NOT NULL CHECK(format IN ('csv','xlsx')),
 bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 3000000),
 expanded_bytes integer NOT NULL CHECK(expanded_bytes BETWEEN 1 AND 12000000),
 sheets integer NOT NULL CHECK(sheets BETWEEN 1 AND 10),
 rows integer NOT NULL CHECK(rows BETWEEN 1 AND 20010),
 columns integer NOT NULL CHECK(columns BETWEEN 0 AND 40),
 cells integer NOT NULL CHECK(cells BETWEEN 0 AND 80040),
 actor_subject text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id),
 UNIQUE(institution_id,sha256),
 FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject)
);
ALTER TABLE aulentis.import_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE aulentis.import_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON aulentis.import_receipts FROM PUBLIC;
CREATE POLICY import_receipt_read ON aulentis.import_receipts FOR SELECT TO aulentis_runtime USING(institution_id=aulentis.current_tenant());
CREATE POLICY import_receipt_append ON aulentis.import_receipts FOR INSERT TO aulentis_runtime WITH CHECK(institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.import_receipts TO aulentis_runtime;
GRANT INSERT(institution_id,sha256,format,bytes,expanded_bytes,sheets,rows,columns,cells,actor_subject) ON aulentis.import_receipts TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_import_receipt() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 IF NOT EXISTS (SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND active AND role='admin') THEN
 RAISE EXCEPTION 'invalid import actor' USING ERRCODE='23514'; END IF;
 IF (SELECT count(*) FROM aulentis.import_receipts WHERE institution_id=NEW.institution_id)>=1000 THEN
 RAISE EXCEPTION 'import receipt quota exceeded' USING ERRCODE='P0701'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_import_receipt() FROM PUBLIC;
CREATE TRIGGER import_receipt_guard BEFORE INSERT ON aulentis.import_receipts FOR EACH ROW EXECUTE FUNCTION aulentis.guard_import_receipt();
