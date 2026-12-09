CREATE TABLE aulentis.applications (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 campus_id uuid, department_id uuid,
 name text NOT NULL CHECK (length(trim(name)) > 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id), UNIQUE(institution_id,name),
 CHECK (department_id IS NULL OR campus_id IS NOT NULL),
 FOREIGN KEY(institution_id,campus_id) REFERENCES aulentis.campuses(institution_id,id),
 FOREIGN KEY(institution_id,campus_id,department_id) REFERENCES aulentis.departments(institution_id,campus_id,id)
);
CREATE INDEX applications_department_idx ON aulentis.applications(institution_id,campus_id,department_id);
CREATE TABLE aulentis.app_versions (
 institution_id uuid NOT NULL, app_id uuid NOT NULL,
 version integer NOT NULL CHECK(version > 0),
 schema_json jsonb NOT NULL CHECK(jsonb_typeof(schema_json) = 'object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,app_id,version),
 FOREIGN KEY(institution_id,app_id) REFERENCES aulentis.applications(institution_id,id)
);
CREATE TABLE aulentis.records (
 institution_id uuid NOT NULL, app_id uuid NOT NULL, schema_version integer NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 values_json jsonb NOT NULL CHECK(jsonb_typeof(values_json) = 'object'),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending','approved','rejected')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision > 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,app_id,schema_version) REFERENCES aulentis.app_versions(institution_id,app_id,version)
);
CREATE INDEX records_version_idx ON aulentis.records(institution_id,app_id,schema_version);
CREATE INDEX records_status_idx ON aulentis.records(institution_id,status,created_at);
