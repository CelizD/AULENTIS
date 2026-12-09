CREATE TABLE aulentis.institutions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
 name text NOT NULL CHECK (length(trim(name)) > 0),
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE aulentis.campuses (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(trim(name)) > 0),
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id), UNIQUE(institution_id,name)
);
CREATE TABLE aulentis.departments (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 campus_id uuid NOT NULL,
 name text NOT NULL CHECK (length(trim(name)) > 0),
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,id), UNIQUE(institution_id,campus_id,name),
 UNIQUE(institution_id,campus_id,id),
 FOREIGN KEY(institution_id,campus_id) REFERENCES aulentis.campuses(institution_id,id)
);
CREATE TABLE aulentis.memberships (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 200),
 role text NOT NULL CHECK (role IN ('admin','designer','reviewer','requester','auditor')),
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,subject)
);
