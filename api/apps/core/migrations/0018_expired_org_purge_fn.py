from django.db import migrations

from apps.core.rls import APP_ROLE

FORWARD_SQL = f"""
CREATE OR REPLACE FUNCTION plans_refuse_published_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.purging_expired_org', true) = OLD.org_id::text
     AND EXISTS (SELECT 1 FROM core_organisation WHERE id = OLD.org_id AND deleted_at IS NOT NULL) THEN
    RETURN OLD;
  END IF;
  IF OLD.state = 'draft' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.state = 'published' AND NEW.state = 'superseded'
     AND NEW.number = OLD.number AND NEW.plan_id = OLD.plan_id
     AND NEW.approved_by_id IS NOT DISTINCT FROM OLD.approved_by_id
     AND NEW.approved_at IS NOT DISTINCT FROM OLD.approved_at
     AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'published plan versions cannot change' USING ERRCODE = 'check_violation';
END $$;

CREATE OR REPLACE FUNCTION plans_refuse_published_membership() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.plan_version_id ELSE NEW.plan_version_id END;
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.purging_expired_org', true) = OLD.org_id::text
     AND EXISTS (SELECT 1 FROM core_organisation WHERE id = OLD.org_id AND deleted_at IS NOT NULL) THEN
    RETURN OLD;
  END IF;
  IF EXISTS (SELECT 1 FROM plans_planversion WHERE id = v AND state <> 'draft')
     OR (TG_OP = 'UPDATE' AND EXISTS (
       SELECT 1 FROM plans_planversion WHERE id = OLD.plan_version_id AND state <> 'draft')) THEN
    RAISE EXCEPTION 'cases of a published plan version cannot change'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE OR REPLACE FUNCTION plans_refuse_used_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.purging_expired_org', true) = OLD.org_id::text
     AND EXISTS (SELECT 1 FROM core_organisation WHERE id = OLD.org_id AND deleted_at IS NOT NULL) THEN
    RETURN OLD;
  END IF;
  IF EXISTS (
    SELECT 1 FROM plans_planversioncase pvc
    JOIN plans_planversion pv ON pv.id = pvc.plan_version_id
    WHERE pvc.case_revision_id = OLD.id AND pv.state <> 'draft'
  ) THEN
    RAISE EXCEPTION 'case revisions used by a published plan version cannot change'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE OR REPLACE FUNCTION reports_refuse_signed_report() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.purging_expired_org', true) = OLD.org_id::text
     AND EXISTS (SELECT 1 FROM core_organisation WHERE id = OLD.org_id AND deleted_at IS NOT NULL) THEN
    RETURN OLD;
  END IF;
  IF OLD.state = 'signed' THEN
    RAISE EXCEPTION 'signed reports cannot change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE OR REPLACE FUNCTION purge_expired_organisation(target_org uuid, cutoff timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  removed jsonb := '{{}}'::jsonb;
  cnt integer;
  tbl text;
  tables text[] := ARRAY[
    'runs_evidencelink',
    'runs_evidence',
    'defects_retest',
    'defects_defect',
    'runs_caseresult',
    'runs_testrun',
    'reports_sharelink',
    'reports_signoff',
    'reports_report',
    'runs_release',
    'changes_changetask',
    'changes_changerequest',
    'ai_aidroppeditem',
    'ai_aidraft',
    'ai_aicall',
    'screens_screenidea',
    'screens_userflow',
    'screens_screen',
    'plans_planversioncase',
    'plans_caserequirement',
    'plans_caserevision',
    'plans_testcase',
    'plans_planversion',
    'plans_testplan',
    'requirements_requirementrevision',
    'requirements_requirement',
    'sources_sourcescreenshot',
    'sources_sourceextraction',
    'sources_sourcedocument',
    'inbox_snooze',
    'inbox_notification',
    'files_storedfile',
    'core_projectcounter',
    'core_projectmember',
    'core_project',
    'core_invitation',
    'core_membership'
  ];
BEGIN
  IF app_current_org() IS DISTINCT FROM target_org THEN
    RAISE EXCEPTION 'org scope mismatch for purge';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core_organisation
    WHERE id = target_org AND deleted_at IS NOT NULL AND deleted_at <= cutoff
  ) THEN
    RETURN removed;
  END IF;

  PERFORM set_config('app.purging_expired_org', target_org::text, true);

  UPDATE plans_testplan SET current_version_id = NULL WHERE org_id = target_org;
  UPDATE defects_defect SET merged_into_id = NULL WHERE org_id = target_org;

  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('DELETE FROM %I WHERE org_id = $1', tbl) USING target_org;
    GET DIAGNOSTICS cnt = ROW_COUNT;
    IF cnt > 0 THEN
      removed := removed || jsonb_build_object(tbl, cnt);
    END IF;
  END LOOP;

  RETURN removed;
END $$;

REVOKE ALL ON FUNCTION purge_expired_organisation(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_expired_organisation(uuid, timestamptz) TO {APP_ROLE};
"""

REVERSE_SQL = """
DROP FUNCTION IF EXISTS purge_expired_organisation(uuid, timestamptz);

CREATE OR REPLACE FUNCTION plans_refuse_published_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state = 'draft' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.state = 'published' AND NEW.state = 'superseded'
     AND NEW.number = OLD.number AND NEW.plan_id = OLD.plan_id
     AND NEW.approved_by_id IS NOT DISTINCT FROM OLD.approved_by_id
     AND NEW.approved_at IS NOT DISTINCT FROM OLD.approved_at
     AND NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'published plan versions cannot change' USING ERRCODE = 'check_violation';
END $$;

CREATE OR REPLACE FUNCTION plans_refuse_published_membership() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.plan_version_id ELSE NEW.plan_version_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM plans_planversion WHERE id = v AND state <> 'draft')
     OR (TG_OP = 'UPDATE' AND EXISTS (
       SELECT 1 FROM plans_planversion WHERE id = OLD.plan_version_id AND state <> 'draft')) THEN
    RAISE EXCEPTION 'cases of a published plan version cannot change'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE OR REPLACE FUNCTION plans_refuse_used_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM plans_planversioncase pvc
    JOIN plans_planversion pv ON pv.id = pvc.plan_version_id
    WHERE pvc.case_revision_id = OLD.id AND pv.state <> 'draft'
  ) THEN
    RAISE EXCEPTION 'case revisions used by a published plan version cannot change'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE OR REPLACE FUNCTION reports_refuse_signed_report() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state = 'signed' THEN
    RAISE EXCEPTION 'signed reports cannot change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
"""


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0017_staff_audit_and_org_controls"),
        ("plans", "0003_security"),
        ("reports", "0003_security"),
    ]

    operations = [
        migrations.RunSQL(FORWARD_SQL, REVERSE_SQL),
    ]
