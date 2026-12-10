-- F04.04: immutable tenant-scoped configuration snapshots.
ALTER TABLE aulentis.institution_settings
 ADD COLUMN brand_name text NOT NULL DEFAULT 'AULENTIS' CHECK(length(brand_name) BETWEEN 1 AND 120),
 ADD COLUMN primary_color text NOT NULL DEFAULT '#2455A4' CHECK(primary_color ~ '^#[0-9A-Fa-f]{6}$'),
 ADD COLUMN secondary_color text NOT NULL DEFAULT '#334155' CHECK(secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
 ADD COLUMN campus_label text NOT NULL DEFAULT 'Campus' CHECK(length(campus_label) BETWEEN 1 AND 60),
 ADD COLUMN department_label text NOT NULL DEFAULT 'Departamento' CHECK(length(department_label) BETWEEN 1 AND 60),
 ADD COLUMN week_start integer NOT NULL DEFAULT 1 CHECK(week_start BETWEEN 1 AND 7),
 ADD COLUMN holidays jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(holidays)='array' AND jsonb_array_length(holidays)<=50),
 ADD COLUMN actor_subject text,
 ADD FOREIGN KEY(institution_id,actor_subject) REFERENCES aulentis.memberships(institution_id,subject);
CREATE POLICY settings_insert ON aulentis.institution_settings FOR INSERT TO aulentis_runtime
 WITH CHECK(institution_id=aulentis.current_tenant() AND actor_subject IS NOT NULL);
GRANT INSERT(institution_id,version,locale,timezone,currency,brand_name,primary_color,secondary_color,campus_label,department_label,week_start,holidays,actor_subject)
 ON aulentis.institution_settings TO aulentis_runtime;
CREATE FUNCTION aulentis.guard_settings_version() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE expected integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.institution_id::text,80402));
 SELECT coalesce(max(version),0)+1 INTO expected FROM aulentis.institution_settings WHERE institution_id=NEW.institution_id;
 IF NEW.version<>expected OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone AND (name LIKE '%/%' OR name='UTC'))
 THEN RAISE EXCEPTION 'invalid configuration version or timezone' USING ERRCODE='23514'; END IF;
 IF NEW.actor_subject IS NOT NULL AND NOT EXISTS(SELECT 1 FROM aulentis.memberships WHERE institution_id=NEW.institution_id AND subject=NEW.actor_subject AND active AND role='admin')
 THEN RAISE EXCEPTION 'invalid configuration actor' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION aulentis.guard_settings_version() FROM PUBLIC;
CREATE TRIGGER guard_settings_version BEFORE INSERT ON aulentis.institution_settings FOR EACH ROW EXECUTE FUNCTION aulentis.guard_settings_version();
