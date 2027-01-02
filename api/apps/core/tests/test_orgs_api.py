"""Organisations, invitations, members and projects, end to end as the restricted app role
(FR-ORG-01 to 03, M1-08, M1-09)."""

import re
import uuid
from datetime import timedelta

import pytest
from allauth.account.models import EmailAddress
from django.core import mail
from django.db import connection
from django.test import Client
from django.utils import timezone

from apps.core.models import (
    AuditEvent,
    Invitation,
    Membership,
    MembershipStatus,
    Organisation,
    OrgRegistry,
    Project,
    ProjectMember,
    Role,
    User,
)
from apps.core.services import hash_token
from apps.core.tenancy import org_scope, scoped, set_scope

pytestmark = pytest.mark.django_db
JSON = "application/json"


def as_app_role():
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def as_owner_role():
    with connection.cursor() as cursor:
        cursor.execute("RESET ROLE")


def signed_in(user: User) -> Client:
    client = Client()
    client.force_login(user)
    return client


def post(client: Client, url: str, body: dict, org: str | None = None):
    headers = {"X-Org": org} if org else {}
    return client.post(url, data=body, content_type=JSON, headers=headers)


def new_user(email: str, name: str = "", verified: bool = True) -> User:
    """A user whose address has been confirmed, as after sign-up (allauth stores the proof)."""
    user = User.objects.create_user(email, "x" * 14, name=name)
    # Sign-up always records the address; it counts only once the person has confirmed it.
    EmailAddress.objects.create(user=user, email=user.email, verified=verified, primary=True)
    return user


def make_org(name: str, owner: User) -> Organisation:
    org_id = uuid.uuid4()
    with org_scope(org_id):
        org = Organisation.objects.create(id=org_id, name=name, slug=name.lower())
        Membership.objects.create(
            org_id=org.id, user=owner, role=Role.OWNER, status=MembershipStatus.ACTIVE
        )
    return org


def add_member(org: Organisation, user: User, role: str) -> Membership:
    with org_scope(org.id):
        return Membership.objects.create(
            org_id=org.id, user=user, role=role, status=MembershipStatus.ACTIVE
        )


# --- Creating an organisation -------------------------------------------------------------


def test_creating_an_organisation_makes_the_creator_its_owner():
    ada = new_user("ada@example.com")
    as_app_role()
    response = post(signed_in(ada), "/api/orgs/", {"name": "Acme Testing"})
    assert response.status_code == 201
    body = response.json()
    assert body["slug"] == "acme-testing" and body["name"] == "Acme Testing"

    me = signed_in(ada).get("/api/me/").json()
    assert [(m["organisation"]["slug"], m["role"], m["status"]) for m in me["memberships"]] == [
        ("acme-testing", "owner", "active")
    ]
    with org_scope(body["id"]):
        event = AuditEvent.objects.get(action="organisation.created")
    assert event.actor_id == ada.id and event.after["slug"] == "acme-testing"


def test_anonymous_users_cannot_create_organisations():
    as_app_role()
    assert post(Client(), "/api/orgs/", {"name": "Nope"}).status_code in (401, 403)


def test_an_address_that_is_taken_gets_a_suffix_when_it_was_not_chosen():
    make_org("Taken", new_user("first@example.com"))
    ada = new_user("ada2@example.com")
    as_app_role()
    response = post(signed_in(ada), "/api/orgs/", {"name": "Taken"})
    assert response.status_code == 201
    assert response.json()["slug"].startswith("taken-") and response.json()["slug"] != "taken"


def test_a_chosen_address_that_is_taken_is_refused():
    make_org("Chosen", new_user("first2@example.com"))
    ada = new_user("ada3@example.com")
    as_app_role()
    response = post(signed_in(ada), "/api/orgs/", {"name": "Another", "slug": "chosen"})
    assert response.status_code == 400


@pytest.mark.parametrize("slug", ["admin", "API", "a", "-bad", "has space", "x" * 41])
def test_reserved_or_malformed_addresses_are_refused(slug):
    ada = new_user("ada4@example.com")
    as_app_role()
    assert post(signed_in(ada), "/api/orgs/", {"name": "Z Org", "slug": slug}).status_code == 400


# --- Invitations --------------------------------------------------------------------------


def invite(owner_client: Client, org: Organisation, email: str, role: str = "qa_engineer"):
    return post(owner_client, "/api/invites/", {"email": email, "role": role}, org.slug)


def token_from_outbox(index: int = -1) -> str:
    match = re.search(r"/invite/([\w-]+)", str(mail.outbox[index].body))
    assert match, "no invitation link in the email"
    return match.group(1)


@pytest.fixture
def team(django_capture_on_commit_callbacks):
    owner = new_user("owner@example.com", "Olu Owner")
    org = make_org("Team", owner)
    invitee = new_user("newbie@example.com", "Nia")
    return org, owner, invitee, django_capture_on_commit_callbacks


def test_invite_then_accept_joins_with_the_role_the_inviter_chose(team):
    org, owner, invitee, capture = team
    as_app_role()
    with capture(execute=True):
        response = invite(signed_in(owner), org, "Newbie@Example.com", "qa_lead")
    assert response.status_code == 201
    assert "token" not in response.content.decode()  # the token goes only to the invitee's inbox

    assert len(mail.outbox) == 1
    assert mail.outbox[0].to == ["newbie@example.com"]
    assert "Team" in mail.outbox[0].subject

    accepted = post(signed_in(invitee), "/api/invites/accept/", {"token": token_from_outbox()})
    assert accepted.status_code == 200 and accepted.json()["slug"] == "team"

    with org_scope(org.id):
        membership = Membership.objects.get(user=invitee)
        assert (membership.role, membership.status) == ("qa_lead", "active")
        assert set(AuditEvent.objects.values_list("action", flat=True)) >= {
            "member.invited",
            "member.joined",
        }
    # And they can now name the organisation.
    body = signed_in(invitee).get("/api/org/", headers={"X-Org": "team"}).json()
    assert body["role"] == "qa_lead"


def test_opening_a_used_link_again_lets_the_member_back_in_and_changes_nothing(team):
    org, owner, invitee, capture = team
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email, "qa_lead")
    token = token_from_outbox()
    first = post(signed_in(invitee), "/api/invites/accept/", {"token": token})
    assert first.status_code == 200
    with org_scope(org.id):
        Membership.objects.filter(user=invitee).update(role=Role.VIEWER)
        accepted_at = Invitation.objects.get().accepted_at

    again = post(signed_in(invitee), "/api/invites/accept/", {"token": token})
    assert again.status_code == 200 and again.json() == first.json()
    with org_scope(org.id):
        assert Membership.objects.get(user=invitee).role == Role.VIEWER
        assert Invitation.objects.get().accepted_at == accepted_at
        assert AuditEvent.objects.filter(action="member.joined").count() == 1


def test_a_used_link_helps_neither_a_removed_member_nor_anyone_else(team):
    org, owner, invitee, capture = team
    mallory = new_user("mallory3@example.com")
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email)
    token = token_from_outbox()
    assert post(signed_in(invitee), "/api/invites/accept/", {"token": token}).status_code == 200
    assert post(signed_in(mallory), "/api/invites/accept/", {"token": token}).status_code == 400

    with org_scope(org.id):
        Membership.objects.filter(user=invitee).update(status=MembershipStatus.REMOVED)
    assert post(signed_in(invitee), "/api/invites/accept/", {"token": token}).status_code == 400
    with org_scope(org.id):
        assert Membership.objects.get(user=invitee).status == MembershipStatus.REMOVED


def test_a_link_to_a_deleted_organisation_is_refused_used_or_not(team):
    org, owner, invitee, capture = team
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email)
        invite(signed_in(owner), org, "late@example.com")
    used, unused = token_from_outbox(0), token_from_outbox(1)
    late = new_user("late@example.com")
    assert post(signed_in(invitee), "/api/invites/accept/", {"token": used}).status_code == 200
    with org_scope(org.id):
        Organisation.objects.filter(pk=org.id).update(deleted_at=timezone.now())
    assert post(signed_in(invitee), "/api/invites/accept/", {"token": used}).status_code == 400
    assert post(signed_in(late), "/api/invites/accept/", {"token": unused}).status_code == 400


def test_an_earlier_replaced_link_works_for_someone_who_has_since_joined(team):
    org, owner, invitee, capture = team
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email)
        invite(signed_in(owner), org, invitee.email)
    first, second = token_from_outbox(0), token_from_outbox(1)
    assert post(signed_in(invitee), "/api/invites/accept/", {"token": first}).status_code == 400
    assert post(signed_in(invitee), "/api/invites/accept/", {"token": second}).status_code == 200
    assert post(signed_in(invitee), "/api/invites/accept/", {"token": first}).status_code == 200


def test_the_token_is_stored_only_as_a_hash(team):
    org, owner, invitee, capture = team
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email)
    token = token_from_outbox()
    with org_scope(org.id):
        stored = Invitation.objects.get().token_hash
    assert token not in stored and len(stored) == 64


def test_an_unverified_address_cannot_accept_an_invitation(team):
    """Knowing the link is not enough: the account must have proved it owns the invited address."""
    org, owner, _, capture = team
    unverified = new_user("unverified@example.com", verified=False)
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, unverified.email)
    token = token_from_outbox()
    assert post(signed_in(unverified), "/api/invites/accept/", {"token": token}).status_code == 400
    assert not Membership.all_objects.filter(user=unverified).exists()

    EmailAddress.objects.filter(user=unverified).update(verified=True)
    assert post(signed_in(unverified), "/api/invites/accept/", {"token": token}).status_code == 200


def test_proving_a_different_address_does_not_help(team):
    org, owner, _, capture = team
    user = new_user("other-address@example.com", verified=False)
    EmailAddress.objects.create(user=user, email="elsewhere@example.com", verified=True)
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, user.email)
    answer = post(signed_in(user), "/api/invites/accept/", {"token": token_from_outbox()})
    assert answer.status_code == 400


def test_someone_else_cannot_use_the_invitation(team):
    org, owner, invitee, capture = team
    mallory = new_user("mallory@example.com")
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email)
    stolen = post(signed_in(mallory), "/api/invites/accept/", {"token": token_from_outbox()})
    assert stolen.status_code == 400
    assert not Membership.all_objects.filter(user=mallory).exists()


def test_every_failure_to_accept_looks_the_same(team):
    org, owner, invitee, capture = team
    mallory = new_user("mallory2@example.com")
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email)
    good = token_from_outbox()
    answers = {
        post(signed_in(invitee), "/api/invites/accept/", {"token": "not-a-real-token"}).content,
        post(signed_in(mallory), "/api/invites/accept/", {"token": good}).content,
    }
    assert len(answers) == 1


def test_an_expired_invitation_cannot_be_accepted(team):
    org, owner, invitee, capture = team
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email)
    with org_scope(org.id):
        # The audit-style trigger covers only the audit table, so expiry can be rewound here.
        Invitation.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
    answer = post(signed_in(invitee), "/api/invites/accept/", {"token": token_from_outbox()})
    assert answer.status_code == 400


def test_inviting_again_replaces_the_earlier_invitation(team):
    org, owner, invitee, capture = team
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email)
        invite(signed_in(owner), org, invitee.email, "viewer")
    first, second = token_from_outbox(0), token_from_outbox(1)
    assert post(signed_in(invitee), "/api/invites/accept/", {"token": first}).status_code == 400
    assert post(signed_in(invitee), "/api/invites/accept/", {"token": second}).status_code == 200
    with org_scope(org.id):
        assert Membership.objects.get(user=invitee).role == "viewer"


def test_an_admin_cannot_invite_an_owner_but_an_owner_can(team):
    org, owner, invitee, capture = team
    admin = new_user("admin@example.com")
    add_member(org, admin, Role.ADMIN)
    as_app_role()
    with capture(execute=True):
        assert invite(signed_in(admin), org, invitee.email, "owner").status_code == 403
        assert invite(signed_in(owner), org, invitee.email, "owner").status_code == 201
        assert invite(signed_in(admin), org, invitee.email, "admin").status_code == 201


def test_existing_members_cannot_be_invited_again(team):
    org, owner, _, _ = team
    as_app_role()
    assert invite(signed_in(owner), org, owner.email).status_code == 400


def test_a_viewer_cannot_invite(team):
    org, _, invitee, _ = team
    add_member(org, invitee, Role.VIEWER)
    as_app_role()
    assert invite(signed_in(invitee), org, "someone@example.com").status_code == 403


def test_holding_a_token_reveals_only_that_invitation(team):
    """The invite-hash scope lets a token holder read their invitation, and nothing else."""
    org, owner, invitee, capture = team
    other = new_user("other-invitee@example.com")
    as_app_role()
    with capture(execute=True):
        invite(signed_in(owner), org, invitee.email)
        invite(signed_in(owner), org, other.email)
    from apps.core.services import hash_token

    with scoped(None, invitee.pk, hash_token(token_from_outbox(0))):
        assert list(Invitation.objects.values_list("email", flat=True)) == [invitee.email]
    set_scope(None, invitee.pk)
    assert Invitation.objects.count() == 0


# --- Members ------------------------------------------------------------------------------


def test_members_lists_the_organisations_people(team):
    org, owner, invitee, _ = team
    add_member(org, invitee, Role.DEVELOPER)
    as_app_role()
    rows = signed_in(owner).get("/api/members/", headers={"X-Org": "team"}).json()
    assert [(r["email"], r["role"]) for r in rows] == [
        ("owner@example.com", "owner"),
        ("newbie@example.com", "developer"),
    ]


def test_members_do_not_include_other_organisations_people(team):
    org, owner, _, _ = team
    make_org("Elsewhere", new_user("elsewhere@example.com"))
    as_app_role()
    rows = signed_in(owner).get("/api/members/", headers={"X-Org": "team"}).json()
    assert [r["email"] for r in rows] == ["owner@example.com"]


def test_only_owners_and_admins_see_email_delivery_warnings(team):
    org, owner, invitee, _ = team
    add_member(org, invitee, Role.DEVELOPER)
    invitee.email_delivery_blocked_address = invitee.email
    invitee.email_delivery_issue = "bounced"
    invitee.save(
        update_fields=[
            "email_delivery_blocked_address",
            "email_delivery_issue",
            "updated_at",
        ]
    )
    as_app_role()

    owner_rows = signed_in(owner).get("/api/members/", headers={"X-Org": "team"}).json()
    blocked_owner_row = next(row for row in owner_rows if row["email"] == invitee.email)
    assert blocked_owner_row["email_delivery_blocked"] is True

    engineer_rows = signed_in(invitee).get("/api/members/", headers={"X-Org": "team"}).json()
    blocked_engineer_row = next(row for row in engineer_rows if row["email"] == invitee.email)
    assert blocked_engineer_row["email_delivery_blocked"] is None


# --- Projects -----------------------------------------------------------------------------


def create_project(client: Client, org: Organisation, **body):
    body = {"name": "Hub", "key": "hube", **body}
    return post(client, "/api/projects/", body, org.slug)


def test_an_admin_creates_a_project_with_members(team):
    org, owner, invitee, _ = team
    add_member(org, invitee, Role.QA_ENGINEER)
    as_app_role()
    response = create_project(
        signed_in(owner), org, client_name="Hube Ltd", member_ids=[str(invitee.id)]
    )
    assert response.status_code == 201
    assert response.json()["key"] == "HUBE" and response.json()["client_name"] == "Hube Ltd"
    with org_scope(org.id):
        assert ProjectMember.objects.filter(user=invitee).count() == 1
        assert AuditEvent.objects.filter(action="project.created").count() == 1


def test_project_keys_are_unique_within_an_organisation(team):
    org, owner, _, _ = team
    as_app_role()
    assert create_project(signed_in(owner), org).status_code == 201
    assert create_project(signed_in(owner), org, key="HUBE").status_code == 400
    assert create_project(signed_in(owner), org, key="x").status_code == 400
    assert create_project(signed_in(owner), org, key="TOOLONGKEY").status_code == 400


@pytest.mark.parametrize("key", ["BETA", "inbox", "Staff", "terms"])
def test_a_project_key_cannot_be_the_name_of_a_page(team, key):
    org, owner, _, _ = team
    as_app_role()
    assert create_project(signed_in(owner), org, key=key).status_code == 400


def test_two_organisations_can_use_the_same_project_key(team):
    org, owner, _, _ = team
    other_owner = new_user("other-owner@example.com")
    other = make_org("Other", other_owner)
    as_app_role()
    assert create_project(signed_in(owner), org).status_code == 201
    assert create_project(signed_in(other_owner), other).status_code == 201


def test_project_members_must_belong_to_the_organisation(team):
    org, owner, _, _ = team
    outsider = new_user("outsider@example.com")
    as_app_role()
    response = create_project(signed_in(owner), org, member_ids=[str(outsider.id)])
    assert response.status_code == 400
    with org_scope(org.id):
        assert not Project.objects.exists()


def test_a_qa_engineer_cannot_create_a_project(team):
    org, _, invitee, _ = team
    add_member(org, invitee, Role.QA_ENGINEER)
    as_app_role()
    assert create_project(signed_in(invitee), org).status_code == 403


def test_members_only_see_projects_they_belong_to(team):
    org, owner, invitee, _ = team
    add_member(org, invitee, Role.QA_ENGINEER)
    as_app_role()
    owners = signed_in(owner)
    create_project(owners, org, name="Mine", key="MINE", member_ids=[str(invitee.id)])
    create_project(owners, org, name="Theirs", key="THEIRS")

    engineer = signed_in(invitee)
    seen = [p["key"] for p in engineer.get("/api/projects/", headers={"X-Org": "team"}).json()]
    assert seen == ["MINE"]
    assert engineer.get("/api/projects/mine/", headers={"X-Org": "team"}).status_code == 200
    assert engineer.get("/api/projects/theirs/", headers={"X-Org": "team"}).status_code == 404

    everything = [p["key"] for p in owners.get("/api/projects/", headers={"X-Org": "team"}).json()]
    assert everything == ["MINE", "THEIRS"]


def test_another_organisations_project_is_not_found(team):
    org, owner, _, _ = team
    other_owner = new_user("other-owner2@example.com")
    other = make_org("Rival", other_owner)
    as_app_role()
    create_project(signed_in(other_owner), other, name="Secret", key="SECRET")
    mine = signed_in(owner)
    assert mine.get("/api/projects/secret/", headers={"X-Org": "team"}).status_code == 404
    assert mine.get("/api/projects/secret/", headers={"X-Org": "rival"}).status_code == 404


# --- Invite-only (the private beta) -----------------------------------------------------------


def test_invite_only_refuses_self_serve_organisations(settings):
    client = signed_in(new_user("someone@x.example"))
    as_app_role()

    settings.BETA_INVITE_ONLY = True
    assert client.get("/api/me/").json()["can_create_org"] is False
    response = post(client, "/api/orgs/", {"name": "Uninvited"})
    assert (response.status_code, response.json()["code"]) == (403, "invite_only")
    assert OrgRegistry.objects.count() == 0

    settings.BETA_INVITE_ONLY = False
    assert client.get("/api/me/").json()["can_create_org"] is True
    assert post(client, "/api/orgs/", {"name": "Uninvited"}).status_code == 201


def test_invite_only_refuses_staff_too(settings):
    settings.BETA_INVITE_ONLY = True
    user = new_user("root@greenlit.example")
    user.is_staff = user.is_superuser = True
    user.save()
    client = signed_in(user)
    as_app_role()
    assert post(client, "/api/orgs/", {"name": "Ours"}).json()["code"] == "invite_only"


@pytest.mark.parametrize("has_project,needs_setup", [(False, True), (True, False)])
def test_an_invited_owner_is_told_when_the_organisation_is_still_empty(has_project, needs_setup):
    """One made for a beta applicant goes through setup; a second owner of a working one not."""
    org_id = uuid.uuid4()
    host = User.objects.create_user("host@setup.example", "x" * 14)
    invited = User.objects.create_user("new@setup.example", "x" * 14)
    EmailAddress.objects.create(user=invited, email=invited.email, verified=True, primary=True)
    with org_scope(org_id):
        Organisation.objects.create(id=org_id, name="Setup Org", slug="setup-org")
        if has_project:
            Project.objects.create(org_id=org_id, name="Checkout", key="CHK")
        Invitation.objects.create(
            org_id=org_id,
            email=invited.email,
            role=Role.OWNER,
            token_hash=hash_token("setup-token"),
            expires_at=timezone.now() + timedelta(days=1),
            invited_by=host,
        )
    client = Client()
    client.force_login(invited)
    response = client.post(
        "/api/invites/accept/", {"token": "setup-token"}, content_type="application/json"
    )
    assert response.status_code == 200, response.content
    assert response.json()["needs_setup"] is needs_setup
