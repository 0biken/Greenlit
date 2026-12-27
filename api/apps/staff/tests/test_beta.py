"""The public beta form: what it stores, what it refuses and what it never gives away."""

import uuid

import pytest
from django.db import connection
from django.test import Client

from apps.core.models import StaffAuditEvent, User
from apps.staff.models import BetaApplication

pytestmark = pytest.mark.django_db

URL = "/api/beta/applications/"
GOOD = {
    "name": "Ada Tester",
    "email": "ada@agency.example",
    "company": "Agency Example",
    "team_type": "agency",
    "note": "A spreadsheet and a chat thread.",
}


@pytest.fixture(autouse=True)
def as_the_running_app(db):
    """Every call runs as the restricted role, so a missing grant fails here."""
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


@pytest.fixture
def real_cache(settings):
    settings.CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": f"beta-{uuid.uuid4()}",
        }
    }


def send(**changes):
    return Client(enforce_csrf_checks=True).post(
        URL, {**GOOD, **changes}, content_type="application/json"
    )


def test_a_signed_out_visitor_can_apply():
    response = send()
    assert response.status_code == 201
    assert response.json() == {"received": True}
    row = BetaApplication.objects.get()
    assert {f: getattr(row, f) for f in GOOD} == GOOD


def test_the_note_is_optional():
    body = {k: v for k, v in GOOD.items() if k != "note"}
    assert Client().post(URL, body, content_type="application/json").status_code == 201
    assert BetaApplication.objects.get().note == ""


@pytest.mark.parametrize(
    "field,value",
    [
        ("name", " "),
        ("email", "not-an-address"),
        ("company", ""),
        ("team_type", "robot"),
        ("note", "x" * 1001),
    ],
)
def test_a_bad_field_is_named_and_nothing_is_stored(field, value):
    response = send(**{field: value})
    assert response.status_code == 400
    assert field in str(response.json())
    assert not BetaApplication.objects.exists()


def test_a_repeat_gets_the_same_answer_and_changes_nothing():
    first = send()
    again = send(email="ADA@agency.example", name="Someone Else")
    assert (again.status_code, again.json()) == (first.status_code, first.json())
    assert BetaApplication.objects.get().name == GOOD["name"]


def test_the_trap_field_stores_nothing_and_says_nothing():
    response = send(website="https://spam.example")
    assert (response.status_code, response.json()) == (201, {"received": True})
    assert not BetaApplication.objects.exists()


def test_the_app_role_holds_only_the_grants_it_needs():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p "
            "WHERE has_table_privilege('greenlit_app', 'staff_betaapplication', p)"
        )
        assert {row[0] for row in cursor.fetchall()} == {"SELECT", "INSERT", "DELETE"}


def test_the_app_role_may_update_only_the_decision_columns():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name = 'staff_betaapplication' AND "
            "has_column_privilege('greenlit_app', 'staff_betaapplication', column_name, 'UPDATE')"
        )
        assert {row[0] for row in cursor.fetchall()} == {
            "status",
            "decided_at",
            "decided_by_id",
            "target_org_id",
        }


def test_the_previous_release_can_still_save_an_application():
    """During a deploy or a rollback, code that does not know about `status` runs on this table."""
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO staff_betaapplication (id, name, email, company, team_type, note, "
            "created_at) VALUES (gen_random_uuid(), 'A', 'a@x.example', 'X', 'other', '', now())"
        )
    assert BetaApplication.objects.get().status == "waiting"


def test_a_new_application_is_waiting():
    send()
    assert BetaApplication.objects.get().status == "waiting"


def test_applications_cannot_be_read_through_the_api():
    send()
    assert Client().get(URL).status_code == 405


def test_one_address_gets_five_tries_an_hour(real_cache):
    codes = [send(email=f"p{i}@agency.example").status_code for i in range(6)]
    assert codes == [201] * 5 + [429]


def test_staff_can_read_and_delete_but_the_audit_log_keeps_no_personal_details(settings):
    settings.ENFORCE_STAFF_MFA = False
    send()
    row = BetaApplication.objects.get()
    with connection.cursor() as cursor:
        cursor.execute("RESET ROLE")
    staff = User.objects.create_superuser("ops@greenlit.example", "x" * 14)
    client = Client()
    client.force_login(staff)
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")

    base = "/admin/staff/betaapplication/"
    assert GOOD["email"] in client.get(base).content.decode()
    assert client.get(f"{base}{row.pk}/change/").status_code == 200
    assert client.get(f"{base}add/").status_code == 403
    assert client.post(f"{base}{row.pk}/delete/", {"post": "yes"}).status_code == 302

    assert not BetaApplication.objects.exists()
    event = StaffAuditEvent.objects.get(target_id=str(row.pk))
    recorded = f"{event.reason} {event.before} {event.after}"
    assert not any(GOOD[f] in recorded for f in ("name", "email", "company", "note"))
