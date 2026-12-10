-- F04.01: a separate operator boundary; ordinary runtime cannot provision tenants.
CREATE TABLE aulentis.institution_settings (
 institution_id uuid NOT NULL REFERENCES aulentis.institutions(id),
 version integer NOT NULL CHECK(version > 0),
 locale text NOT NULL CHECK(locale IN ('es-MX','en-US')),
 timezone text NOT NULL,
 currency text NOT NULL CHECK(currency IN ('MXN','USD')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,version)
);
CREATE TABLE aulentis.initial_admin_invitations (
 institution_id uuid PRIMARY KEY REFERENCES aulentis.institutions(id),
 subject text NOT NULL,
 token_hash text NOT NULL CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL,
 used_at timestamptz,
 FOREIGN KEY(institution_id,subject) REFERENCES aulentis.memberships(institution_id,subject)
);
CREATE TABLE aulentis.onboarding_receipts (
 request_id uuid PRIMARY KEY,
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
 institution_id uuid NOT NULL UNIQUE REFERENCES aulentis.institutions(id),
 campus_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(institution_id,campus_id) REFERENCES aulentis.campuses(institution_id,id)
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['institution_settings','initial_admin_invitations','onboarding_receipts'] LOOP
  EXECUTE format('ALTER TABLE aulentis.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE aulentis.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON aulentis.%I FROM PUBLIC',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['institutions','campuses','memberships','institution_settings','initial_admin_invitations'] LOOP
  EXECUTE format('CREATE POLICY onboarding_migrator ON aulentis.%I TO aulentis_migrator USING (%I=aulentis.current_tenant()) WITH CHECK (%I=aulentis.current_tenant())',t,
  CASE WHEN t='institutions' THEN 'id' ELSE 'institution_id' END,
  CASE WHEN t='institutions' THEN 'id' ELSE 'institution_id' END);
 END LOOP;
END $$;
CREATE POLICY operator_receipts ON aulentis.onboarding_receipts TO aulentis_migrator USING (true) WITH CHECK (true);
CREATE POLICY tenant_scope ON aulentis.institution_settings TO aulentis_runtime USING (institution_id=aulentis.current_tenant());
CREATE POLICY tenant_scope ON aulentis.initial_admin_invitations TO aulentis_runtime USING (institution_id=aulentis.current_tenant()) WITH CHECK (institution_id=aulentis.current_tenant());
GRANT SELECT ON aulentis.institution_settings,aulentis.initial_admin_invitations TO aulentis_runtime;
GRANT UPDATE(used_at) ON aulentis.initial_admin_invitations TO aulentis_runtime;
GRANT EXECUTE ON FUNCTION aulentis.current_tenant() TO aulentis_migrator;
CREATE FUNCTION aulentis.provision_institution(p_request uuid,p_slug text,p_name text,p_campus text,p_subject text,p_token_hash text,p_locale text,p_timezone text,p_currency text)
RETURNS TABLE(institution_id uuid,campus_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE fp text; existing aulentis.onboarding_receipts%ROWTYPE; tid uuid; cid uuid;
BEGIN
 IF p_request IS NULL OR p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(p_slug)>80
 OR p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 160
 OR p_campus IS NULL OR length(trim(p_campus)) NOT BETWEEN 1 AND 160
 OR p_subject IS NULL OR length(p_subject) NOT BETWEEN 1 AND 200
 OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$'
 OR p_locale IS NULL OR p_locale NOT IN ('es-MX','en-US')
 OR p_currency IS NULL OR p_currency NOT IN ('MXN','USD')
 OR p_timezone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name=p_timezone AND (name LIKE '%/%' OR name='UTC'))
 THEN RAISE EXCEPTION 'invalid onboarding input' USING ERRCODE='22023'; END IF;
 fp:=encode(sha256(convert_to(jsonb_build_array(p_slug,p_name,p_campus,p_subject,p_token_hash,p_locale,p_timezone,p_currency)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request::text,70401));
 SELECT * INTO existing FROM aulentis.onboarding_receipts r WHERE r.request_id=p_request;
 IF FOUND THEN
  IF existing.fingerprint<>fp THEN RAISE EXCEPTION 'idempotency conflict' USING ERRCODE='23505'; END IF;
  RETURN QUERY SELECT existing.institution_id,existing.campus_id; RETURN;
 END IF;
 tid:=gen_random_uuid(); cid:=gen_random_uuid();
 PERFORM set_config('app.institution_id',tid::text,true);
 INSERT INTO aulentis.institutions(id,slug,name) VALUES(tid,p_slug,trim(p_name));
 INSERT INTO aulentis.campuses(institution_id,id,name) VALUES(tid,cid,trim(p_campus));
 INSERT INTO aulentis.memberships(institution_id,subject,role,active) VALUES(tid,p_subject,'admin',false);
 INSERT INTO aulentis.initial_admin_invitations(institution_id,subject,token_hash,expires_at) VALUES(tid,p_subject,p_token_hash,now()+interval '24 hours');
 INSERT INTO aulentis.institution_settings(institution_id,version,locale,timezone,currency) VALUES(tid,1,p_locale,p_timezone,p_currency);
 INSERT INTO aulentis.onboarding_receipts(request_id,fingerprint,institution_id,campus_id) VALUES(p_request,fp,tid,cid);
 PERFORM set_config('app.institution_id','',true);
 RETURN QUERY SELECT tid,cid;
END $$;
REVOKE ALL ON FUNCTION aulentis.provision_institution(uuid,text,text,text,text,text,text,text,text) FROM PUBLIC,aulentis_runtime,aulentis_reader;
GRANT EXECUTE ON FUNCTION aulentis.provision_institution(uuid,text,text,text,text,text,text,text,text) TO aulentis_onboarding;
