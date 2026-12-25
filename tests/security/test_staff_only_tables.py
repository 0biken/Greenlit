"""Per-organisation staff tables stay inside staff code (decision 016).

`staff.OrgUsageRollup` and `staff.OrgFeatureFlag` hold one row per organisation but key it by
`target_org_id`, outside row-level security, so operators can see every organisation at once.
Any tenant-facing code that read them would see every organisation's usage and flags, so only
the staff app and the flag resolver may import them. `staff.BetaApplication` holds the contact
details of people who applied for the beta, which no tenant-facing code has a reason to read.
"""

import ast
from pathlib import Path

APPS = Path(__file__).resolve().parents[2] / "api" / "apps"
STAFF_ONLY_MODELS = {"OrgUsageRollup", "OrgFeatureFlag", "BetaApplication"}
ALLOWED = {
    APPS / "core" / "flags.py",  # reads one organisation's overrides, by its own org ID
}


def _imports_staff_only_model(path: Path) -> bool:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.ImportFrom)
            and node.module
            and node.module.startswith("apps.staff")
        ):
            if any(alias.name in STAFF_ONLY_MODELS for alias in node.names):
                return True
    return False


def test_only_staff_code_imports_the_cross_org_staff_tables():
    offenders = [
        str(path.relative_to(APPS))
        for path in APPS.rglob("*.py")
        if "staff" not in path.relative_to(APPS).parts[:1]
        and "migrations" not in path.parts
        and path not in ALLOWED
        and _imports_staff_only_model(path)
    ]
    assert offenders == []
