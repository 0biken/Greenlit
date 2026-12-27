"""Long lists come in pages, and say how many rows there are (nothing is left out silently)."""

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from tests.lab import Lab

from apps.core.models import Role
from apps.plans.models import CaseRevision
from apps.staff.services import get_platform_overview, list_organisations

pytestmark = pytest.mark.django_db


@pytest.fixture
def lab():
    return Lab()


def _get(lab, path):
    return lab.call(lab.users[Role.OWNER.value], "get", path)


def test_pages_cover_every_defect_once(lab):
    for n in range(5):
        lab.defect(f"Bug {n}")
    url = f"/api/projects/{lab.project.key}/defects/"
    seen = []
    for offset in (0, 2, 4):
        response = _get(lab, f"{url}?limit=2&offset={offset}")
        assert response.headers["X-Total-Count"] == "5"
        seen += [row["display_id"] for row in response.json()]
    assert len(seen) == len(set(seen)) == 5


def test_the_coverage_filter_applies_before_the_page_is_cut(lab):
    covered = [lab.requirement(f"Covered {n}") for n in range(2)]
    for n in range(3):
        lab.requirement(f"Open {n}")
    lab.plan(cases=[("Pays", covered)])
    url = f"/api/projects/{lab.project.key}/requirements/"
    response = _get(lab, f"{url}?coverage=uncovered&limit=2")
    assert [r["title"] for r in response.json()] == ["Open 0", "Open 1"]
    assert response.headers["X-Total-Count"] == "3"
    assert _get(lab, f"{url}?coverage=covered").headers["X-Total-Count"] == "2"


@pytest.mark.parametrize("name", ["defects", "requirements", "runs", "sources"])
@pytest.mark.parametrize("query", ["limit=0", "limit=501", "limit=x", "offset=-1"])
def test_a_page_that_makes_no_sense_is_refused(lab, name, query):
    assert _get(lab, f"/api/projects/{lab.project.key}/{name}/?{query}").status_code == 400


def test_the_trash_is_paged_across_projects_and_defects(lab):
    for n in range(3):
        defect = lab.defect(f"Gone {n}")
        path = f"/api/projects/{lab.project.key}/defects/{defect.display_no}/"
        assert lab.call(lab.users[Role.OWNER.value], "delete", path).status_code == 204
    first = _get(lab, "/api/trash/?limit=2")
    second = _get(lab, "/api/trash/?limit=2&offset=2")
    assert first.headers["X-Total-Count"] == second.headers["X-Total-Count"] == "3"
    assert len({row["id"] for row in first.json() + second.json()}) == 3


def test_search_finds_a_case_by_its_present_title_only(lab):
    _, _, revisions = lab.plan(cases=[("Zebra old", [])])
    with lab.scope():
        old = revisions[0]
        CaseRevision.objects.create(
            org_id=old.org_id,
            test_case=old.test_case,
            rev_no=old.rev_no + 1,
            title="Giraffe new",
            steps=old.steps,
            expected=old.expected,
        )
    assert _get(lab, "/api/search/?q=Zebra").json() == []
    assert [r["title"] for r in _get(lab, "/api/search/?q=Giraffe").json()] == ["Giraffe new"]


@pytest.mark.parametrize("page,limit", [(list_organisations, 5), (get_platform_overview, 6)])
def test_staff_pages_ask_little_of_each_organisation(lab, page, limit):
    """An organisation has its own scope, so some queries for each are unavoidable."""

    def queries() -> int:
        with CaptureQueriesContext(connection) as captured:
            page()
        return len(captured)

    one = queries()
    Lab(slug="second-lab", key="TWO")
    assert queries() - one <= limit
