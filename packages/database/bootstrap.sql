-- Run once by an authorized database administrator, before migrations.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='aulentis_migrator') THEN
    CREATE ROLE aulentis_migrator NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='aulentis_runtime') THEN
    CREATE ROLE aulentis_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='aulentis_onboarding') THEN
    CREATE ROLE aulentis_onboarding NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='aulentis_reader') THEN
    CREATE ROLE aulentis_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS aulentis AUTHORIZATION aulentis_migrator;
REVOKE ALL ON SCHEMA aulentis FROM PUBLIC;
GRANT USAGE ON SCHEMA aulentis TO aulentis_runtime, aulentis_reader, aulentis_onboarding;
