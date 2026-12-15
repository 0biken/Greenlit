"""The running app's database role holds only what the migrations grant it (SEC §5, core 0020).

Blanket or default grants to `greenlit_app` silently widen every narrow grant: they gave it
UPDATE and DELETE on the append-only audit logs. These tests pin the narrow grants, prove the
repair migration takes the excess back, and stop the setup scripts granting it again.
"""

import importlib
import re
from pathlib import Path

import pytest
from django.db import connection

from apps.core.rls import APP_ROLE

ROOT = Path(__file__).resolve().parents[2]
PRIVILEGES = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE")

EXPECTED = {
    "core_auditevent": {"SELECT", "INSERT"},
    "core_staffauditevent": {"SELECT", "INSERT"},
    "reports_signoff": {"SELECT", "INSERT"},
    "defects_retest": {"SELECT", "INSERT", "DELETE"},
    "core_user": {"SELECT", "INSERT", "UPDATE"},
    "auth_group": {"SELECT"},
    "django_content_type": {"SELECT"},
    "django_migrations": {"SELECT"},
    "django_admin_log": set(),
}

repair = importlib.import_module("apps.core.migrations.0020_revoke_blanket_app_grants")


def _held(table: str) -> set[str]:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT p FROM unnest(%s::text[]) p WHERE has_table_privilege(%s, %s, p)",
            [list(PRIVILEGES), APP_ROLE, f"public.{table}"],
        )
        return {row[0] for row in cursor.fetchall()}


@pytest.mark.django_db
def test_app_role_holds_only_its_migration_grants():
    assert {table: _held(table) for table in EXPECTED} == EXPECTED
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_default_acl WHERE array_to_string(defaclacl, ',') LIKE %s",
            [f"%{APP_ROLE}=%"],
        )
        assert cursor.fetchone()[0] == 0


@pytest.mark.django_db
def test_repair_migration_takes_back_blanket_grants():
    with connection.cursor() as cursor:
        cursor.execute(
            f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {APP_ROLE}"
        )
        cursor.execute(
            f"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO {APP_ROLE}"
        )
        assert "UPDATE" in _held("core_auditevent")

        cursor.execute(repair.FORWARD)

    assert {table: _held(table) for table in EXPECTED} == EXPECTED


SETUP_SCRIPTS = [
    "docker/postgres-init.sql",
    "docker/production/postgres-init-prod.sh",
    "docker/production/render-predeploy.sh",
    "docs/local-setup-no-docker.md",
]
BLANKET = re.compile(r"DEFAULT\s+PRIVILEGES|ON\s+ALL\s+(TABLES|SEQUENCES)", re.IGNORECASE)


@pytest.mark.parametrize("path", SETUP_SCRIPTS)
def test_setup_scripts_grant_no_blanket_table_rights(path):
    text = (ROOT / path).read_text(encoding="utf-8")
    if path.endswith(".md"):
        # In the setup guide only the commands count, not the prose that explains them.
        text = "\n".join(re.findall(r"```[a-z]*\n(.*?)```", text, re.DOTALL))
    # Comments may explain why; only statements count.
    statements = [line for line in text.splitlines() if not line.lstrip().startswith(("--", "#"))]
    assert not [line for line in statements if BLANKET.search(line)]
