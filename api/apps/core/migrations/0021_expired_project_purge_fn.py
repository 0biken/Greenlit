"""Let the nightly purge erase a whole project 30 days after it was deleted (decision 017).

A project's records point at each other through protected keys, and some of them are frozen, so
the ordinary purge could never remove a deleted project. This follows the expired-organisation
purge (0018, 0019): one SECURITY DEFINER function deletes the project's rows, and the triggers
that freeze records let a delete through when the record's project was deleted 30 days ago.
"""

import importlib

from django.db import migrations

from apps.core.rls import APP_ROLE

_0018 = importlib.import_module("apps.core.migrations.0018_expired_org_purge_fn")
_0019 = importlib.import_module(
    "apps.core.migrations.0019_merge_retest_purge_for_expired_org"
)
_FROZEN_BEFORE = _0018.FORWARD_SQL[
    : _0018.FORWARD_SQL.index("CREATE OR REPLACE FUNCTION purge_expired_organisation")
]
_RETEST_BEFORE = _0019.RETEST_GUARD

# How each frozen row finds its project.
_PROJECT_OF = {
    "plans_refuse_published_version": "SELECT project_id FROM plans_testplan WHERE id = OLD.plan_id",
    "plans_refuse_published_membership": (
        "SELECT p.project_id FROM plans_testplan p "
        "JOIN plans_planversion v ON v.plan_id = p.id WHERE v.id = OLD.plan_version_id"
    ),
    "plans_refuse_used_revision": (
        "SELECT project_id FROM plans_testcase WHERE id = OLD.test_case_id"
    ),
    "reports_refuse_signed_report": "SELECT OLD.project_id",
    "retest_delete_only_after_defect_expired": (
        "SELECT project_id FROM defects_defect WHERE id = OLD.defect_id"
    ),
}


def _exempt_expired_projects(sql: str) -> str:
    """Add the exemption as the first statement of every trigger function in `sql`."""
    head, *functions = sql.split("CREATE OR REPLACE FUNCTION ")
    out = [head]
    for function in functions:
        project = _PROJECT_OF[function[: function.index("(")]]
        assert function.count("\nBEGIN\n") == 1
        out.append(
            "CREATE OR REPLACE FUNCTION "
            + function.replace(
                "\nBEGIN\n",
                "\nBEGIN\n"
                f"  IF TG_OP = 'DELETE' AND project_expired(({project})) THEN\n"
                "    RETURN OLD;\n"
                "  END IF;\n",
            )
        )
    return "".join(out)


PROJECT_EXPIRED = """
CREATE FUNCTION project_expired(target_project uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM core_project
    WHERE id = target_project AND deleted_at <= statement_timestamp() - interval '30 days'
  )
$$;
"""

PURGE_PROJECT = f"""
CREATE FUNCTION purge_expired_project(target_project uuid, cutoff timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  removed jsonb := '{{}}'::jsonb;
  cnt integer;
  step text[];
  target_org uuid;
  calls uuid[];    -- AI calls made for this project
  records uuid[];  -- everything a snooze, notification or AI draft can name without a key
  steps text[][] := ARRAY[
    ['runs_evidencelink', 'evidence_id IN (SELECT id FROM runs_evidence WHERE project_id = $1)'],
    ['runs_evidence', 'project_id = $1'],
    ['defects_retest', 'defect_id IN (SELECT id FROM defects_defect WHERE project_id = $1)'],
    ['defects_defect', 'project_id = $1'],
    ['runs_caseresult', 'run_id IN (SELECT id FROM runs_testrun WHERE project_id = $1)'],
    ['runs_testrun', 'project_id = $1'],
    ['reports_sharelink', 'report_id IN (SELECT id FROM reports_report WHERE project_id = $1)'],
    ['reports_signoff', 'release_id IN (SELECT id FROM runs_release WHERE project_id = $1)'],
    ['reports_report', 'project_id = $1'],
    ['changes_changetask',
     'change_request_id IN (SELECT id FROM changes_changerequest WHERE project_id = $1)'],
    ['changes_changerequest', 'project_id = $1'],
    ['runs_release', 'project_id = $1'],
    ['screens_screenidea',
     'screen_id IN (SELECT s.id FROM screens_screen s JOIN sources_sourcedocument d'
     ' ON d.id = s.source_id WHERE d.project_id = $1)'],
    ['screens_userflow',
     'source_id IN (SELECT id FROM sources_sourcedocument WHERE project_id = $1)'],
    ['screens_screen',
     'source_id IN (SELECT id FROM sources_sourcedocument WHERE project_id = $1)'],
    ['plans_planversioncase',
     'plan_version_id IN (SELECT v.id FROM plans_planversion v JOIN plans_testplan p'
     ' ON p.id = v.plan_id WHERE p.project_id = $1)'],
    ['plans_caserequirement',
     'case_revision_id IN (SELECT r.id FROM plans_caserevision r JOIN plans_testcase c'
     ' ON c.id = r.test_case_id WHERE c.project_id = $1)'],
    ['plans_caserevision',
     'test_case_id IN (SELECT id FROM plans_testcase WHERE project_id = $1)'],
    ['plans_testcase', 'project_id = $1'],
    ['plans_planversion', 'plan_id IN (SELECT id FROM plans_testplan WHERE project_id = $1)'],
    ['plans_testplan', 'project_id = $1'],
    ['requirements_requirementrevision',
     'requirement_id IN (SELECT id FROM requirements_requirement WHERE project_id = $1)'],
    ['requirements_requirement', 'project_id = $1'],
    ['sources_sourcescreenshot',
     'document_id IN (SELECT id FROM sources_sourcedocument WHERE project_id = $1)'],
    ['sources_sourceextraction',
     'document_id IN (SELECT id FROM sources_sourcedocument WHERE project_id = $1)'],
    ['sources_sourcedocument', 'project_id = $1'],
    ['files_storedfile', 'project_id = $1'],
    ['core_projectcounter', 'project_id = $1'],
    ['core_projectmember', 'project_id = $1'],
    ['core_project', 'id = $1']
  ];
BEGIN
  -- Row-level security already limits every statement to the organisation in scope; an expired
  -- project of another organisation is simply not found here.
  SELECT org_id INTO target_org FROM core_project
    WHERE id = target_project
      AND deleted_at <= LEAST(cutoff, statement_timestamp() - interval '30 days');
  IF target_org IS NULL OR target_org IS DISTINCT FROM app_current_org() THEN
    RETURN removed;
  END IF;

  SELECT array_agg(id) INTO records FROM (
    SELECT id FROM requirements_requirement WHERE project_id = target_project
    UNION ALL SELECT id FROM defects_defect WHERE project_id = target_project
    UNION ALL SELECT id FROM plans_testcase WHERE project_id = target_project
    UNION ALL SELECT r.id FROM plans_caserevision r JOIN plans_testcase c ON c.id = r.test_case_id
      WHERE c.project_id = target_project
    UNION ALL SELECT r.id FROM runs_caseresult r JOIN runs_testrun t ON t.id = r.run_id
      WHERE t.project_id = target_project
  ) named;
  -- A call's stored reply repeats the project's text, so it goes too.
  SELECT array_agg(DISTINCT id) INTO calls FROM (
    SELECT c.id FROM ai_aicall c JOIN sources_sourcedocument d ON d.id = c.source_id
      WHERE d.project_id = target_project
    UNION ALL SELECT call_id FROM ai_aidraft WHERE target_id = ANY (records)
    UNION ALL SELECT call_id FROM reports_report WHERE project_id = target_project
    UNION ALL SELECT call_id FROM changes_changerequest WHERE project_id = target_project
  ) made WHERE id IS NOT NULL;

  UPDATE plans_testplan SET current_version_id = NULL WHERE project_id = target_project;
  UPDATE defects_defect SET merged_into_id = NULL WHERE project_id = target_project;

  DELETE FROM inbox_snooze WHERE target_id = ANY (records);
  DELETE FROM inbox_notification WHERE target_id = ANY (records);
  DELETE FROM ai_aidraft WHERE target_id = ANY (records);
  -- A stored reply can be reused, so a call another project's drafts still need is kept.
  calls := ARRAY(SELECT unnest(calls) EXCEPT SELECT call_id FROM ai_aidraft);
  DELETE FROM ai_aidroppeditem WHERE call_id = ANY (calls);
  DELETE FROM ai_aicall WHERE id = ANY (calls);
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt > 0 THEN
    removed := removed || jsonb_build_object('ai_aicall', cnt);
  END IF;

  FOREACH step SLICE 1 IN ARRAY steps LOOP
    EXECUTE format('DELETE FROM %I WHERE ', step[1]) || step[2] USING target_project;
    GET DIAGNOSTICS cnt = ROW_COUNT;
    IF cnt > 0 THEN
      removed := removed || jsonb_build_object(step[1], cnt);
    END IF;
  END LOOP;

  RETURN removed;
END $$;

REVOKE ALL ON FUNCTION purge_expired_project(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_expired_project(uuid, timestamptz) TO {APP_ROLE};
"""


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0020_revoke_blanket_app_grants"),
        ("defects", "0008_retest_purge"),
    ]

    operations = [
        migrations.RunSQL(PROJECT_EXPIRED, "DROP FUNCTION project_expired(uuid)"),
        migrations.RunSQL(_exempt_expired_projects(_FROZEN_BEFORE), _FROZEN_BEFORE),
        migrations.RunSQL(_exempt_expired_projects(_RETEST_BEFORE), _RETEST_BEFORE),
        migrations.RunSQL(
            PURGE_PROJECT, "DROP FUNCTION purge_expired_project(uuid, timestamptz)"
        ),
    ]
