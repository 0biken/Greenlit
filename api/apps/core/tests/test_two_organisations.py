"""A person who belongs to two organisations, seen from inside one of them.

People can read their own memberships before an organisation is chosen. Once one is chosen they
must see only that organisation's, or a query that trusts row-level security picks up their role
somewhere else (migration 0017).

Everything runs as the restricted app role, so row-level security applies whoever owns the tables.
"""

import io
import json
import zipfile

import pytest
from allauth.account.models import EmailAddress
from django.db import connection
from django.test import Client

from apps.core import services
from apps.core.models import Membership, MembershipStatus, Organisation, Role, User
from apps.core.services import create_organisation, invite_member
from apps.core.tenancy import org_scope, set_scope

pytestmark = pytest.mark.django_db
JSON = "application/json"


def as_app_role() -> None:
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def person(email: str) -> User:
    user = User.objects.create_user(email, "x" * 14, name=email.split("@")[0])
    EmailAddress.objects.create(user=user, email=email, verified=True, primary=True)
    return user


def client_for(user: User, org: Organisation | None = None) -> Client:
    client = Client()
    client.force_login(user)
    if org is not None:
        client.defaults["HTTP_X_ORG"] = org.slug
    return client


@pytest.fixture
def two_organisations():
    """`both` owns "Home" and is a viewer in "Away", which `other` owns."""
    both, other = person("both@example.test"), person("other@example.test")
    home = create_organisation(both, "Home", "home-org")
    away = create_organisation(other, "Away", "away-org")
    with org_scope(away.pk):
        Membership.objects.create(
            org_id=away.pk, user=both, role=Role.VIEWER, status=MembershipStatus.ACTIVE
        )
    return both, other, home, away


def test_inside_an_organisation_memberships_elsewhere_are_invisible(two_organisations):
    both, _, home, away = two_organisations
    as_app_role()

    set_scope(home.pk, both.pk)
    assert list(Membership.objects.filter(user=both).values_list("org_id", "role")) == [
        (home.pk, Role.OWNER)
    ]
    assert list(Organisation.objects.values_list("pk", flat=True)) == [home.pk]

    # With no organisation chosen they still see all of their own.
    set_scope(None, both.pk)
    assert set(Membership.objects.values_list("org_id", flat=True)) == {home.pk, away.pk}
    assert set(Organisation.objects.values_list("pk", flat=True)) == {home.pk, away.pk}


def test_members_lists_each_person_once_with_their_role_here(two_organisations):
    both, _, home, _ = two_organisations
    as_app_role()
    rows = client_for(both, home).get("/api/members/").json()
    assert [(r["email"], r["role"]) for r in rows] == [("both@example.test", "owner")]


def test_the_export_lists_only_this_organisations_members(
    two_organisations, django_capture_on_commit_callbacks
):
    both, _, home, _ = two_organisations
    as_app_role()
    client = client_for(both, home)
    with django_capture_on_commit_callbacks(execute=True):
        client.post("/api/org/export/")
    link = client.get("/api/org/export/").json()["url"]
    content = b"".join(Client().get(link).streaming_content)
    rows = json.loads(zipfile.ZipFile(io.BytesIO(content)).read("records/core_membership.json"))
    assert [(m["user_id"], m["role"]) for m in rows] == [(str(both.pk), "owner")]


@pytest.mark.parametrize("url", ["/api/me/", "/api/me/export/"])
def test_your_own_account_lists_every_organisation_even_when_one_is_named(two_organisations, url):
    both, _, home, _ = two_organisations
    as_app_role()
    body = client_for(both, home).get(url).json()
    if "records" in body:
        found = {(m["slug"], m["role"]) for m in body["records"]["memberships"]}
    else:
        found = {(m["organisation"]["slug"], m["role"]) for m in body["memberships"]}
    assert found == {("home-org", "owner"), ("away-org", "viewer")}


def test_an_owner_of_two_organisations_can_put_themselves_on_a_project(two_organisations):
    both, _, home, _ = two_organisations
    as_app_role()
    client = client_for(both, home)
    res = client.post(
        "/api/projects/",
        {"name": "Checkout", "key": "CHK", "member_ids": [str(both.pk)]},
        content_type=JSON,
    )
    assert res.status_code == 201, res.content
    rows = client.get("/api/projects/CHK/members/").json()
    assert [(r["email"], r["role"]) for r in rows] == [("both@example.test", "owner")]


@pytest.mark.parametrize("names_own_organisation", [False, True])
def test_someone_already_in_an_organisation_can_join_another(
    two_organisations, monkeypatch, names_own_organisation
):
    _, other, _, away = two_organisations
    newcomer = person("newcomer@example.test")
    own = create_organisation(newcomer, "Own", "own-org")
    token = "t" * 43
    monkeypatch.setattr(services.secrets, "token_urlsafe", lambda _: token)
    with org_scope(away.pk, other.pk):
        inviter = Membership.objects.get(user=other)
        invite_member(inviter, away, newcomer.email, Role.DEVELOPER)
    as_app_role()

    client = client_for(newcomer, own if names_own_organisation else None)
    res = client.post("/api/invites/accept/", {"token": token}, content_type=JSON)

    assert res.status_code == 200, res.content
    assert res.json()["slug"] == "away-org"
    memberships = client_for(newcomer).get("/api/me/").json()["memberships"]
    assert {(m["organisation"]["slug"], m["role"]) for m in memberships} == {
        ("own-org", "owner"),
        ("away-org", "developer"),
    }
