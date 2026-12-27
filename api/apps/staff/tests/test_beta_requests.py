"""Deciding on beta applications: who may, what each decision does, and what is never recorded."""

import json
import logging
import threading
import uuid

import pytest
from allauth.account.models import EmailAddress
from django.core import mail
from django.db import connection
from tests.support import latest_link_key

from apps.core.models import (
    Invitation,
    OrgRegistry,
    Role,
    StaffAuditEvent,
    User,
)
from apps.core.services import ServiceError, accept_invitation
from apps.core.tenancy import org_scope
from apps.staff import services
from apps.staff.models import BetaApplication
from apps.staff.services import onboarding
from apps.staff.tests.test_staff_api import as_app_role, make_staff_user

pytestmark = pytest.mark.django_db

EMAIL = "ada@agency.example"
NAME = "Ada Tester"
REASON = "Fits the design partner profile"


def apply(**changes) -> BetaApplication:
    fields = {
        "name": NAME,
        "email": EMAIL,
        "company": "Agency Example",
        "team_type": "in_house",
        "note": "A spreadsheet and a chat thread.",
    }
    return BetaApplication.objects.create(**{**fields, **changes})


def accept(actor, application, **changes) -> dict:
    fields: dict[str, object] = {
        "name": "Agency Example",
        "slug": None,
        "plan_tier": "design_partner",
        "ai_allowance": 2000,
        "enabled_module_flags": [],
        "reason": REASON,
    }
    return services.accept_beta_application(actor, application.pk, **{**fields, **changes})


def refused(call, *args, **kwargs) -> str:
    with pytest.raises(ServiceError) as caught:
        call(*args, **kwargs)
    return caught.value.code


@pytest.fixture
def ops(db):
    """An operator; everything after this runs as the restricted role."""
    user = make_staff_user("ops@greenlit.example", group="ops")
    as_app_role()
    return user


@pytest.fixture
def commit(django_capture_on_commit_callbacks):
    return lambda: django_capture_on_commit_callbacks(execute=True)


def verified_applicant() -> User:
    user = User.objects.create_user(EMAIL, "x" * 14)
    EmailAddress.objects.create(user=user, email=EMAIL, verified=True, primary=True)
    return user


# --- Accept -----------------------------------------------------------------------------------


def test_accept_creates_the_org_invites_the_applicant_and_marks_the_request(ops, commit):
    application = apply()
    with commit():
        result = accept(ops, application)

    assert result["status"] == "accepted"
    assert result["decided_by_email"] == ops.email
    assert result["decided_at"] is not None
    assert result["organisation"]["slug"] == "agency-example"
    assert result["organisation"]["owner_joined"] is False
    assert result["organisation"]["deleted"] is False
    assert [m.to for m in mail.outbox] == [[EMAIL]]


def test_accepting_twice_is_refused_and_makes_one_org(ops):
    application = apply()
    accept(ops, application)
    assert refused(accept, ops, application, slug="second-try") == "already_decided"
    assert OrgRegistry.objects.count() == 1


def test_an_unknown_request_is_not_found(ops):
    assert refused(accept, ops, BetaApplication()) == "not_found"


def test_a_taken_address_leaves_the_request_waiting(ops, commit):
    accept(ops, apply(email="first@agency.example"))
    events = StaffAuditEvent.objects.count()
    application = apply()
    with commit():
        assert refused(accept, ops, application) == "slug_taken"
    application.refresh_from_db()
    assert application.status == "waiting"
    assert StaffAuditEvent.objects.count() == events
    assert mail.outbox == []


def test_a_failed_email_keeps_the_acceptance_and_logs_no_address(ops, commit, monkeypatch, caplog):
    def down(*args):
        raise RuntimeError(f"could not deliver to {EMAIL}")

    monkeypatch.setattr(onboarding, "send_transactional_email", down)
    application = apply()
    with caplog.at_level(logging.WARNING), commit():
        result = accept(ops, application)

    application.refresh_from_db()
    assert application.status == "accepted"
    with org_scope(result["organisation"]["id"]):
        invitation = Invitation.objects.get()
    assert str(invitation.pk) in caplog.text
    assert EMAIL not in caplog.text


@pytest.mark.django_db(transaction=True)
def test_two_people_accepting_at_once_make_one_org():
    actors = [make_staff_user(f"ops{i}@greenlit.example", group="ops") for i in range(2)]
    application = apply()
    barrier = threading.Barrier(2, timeout=20)
    outcomes: list[str] = []

    def run(index: int):
        try:
            barrier.wait()
            accept(actors[index], application, slug=f"attempt-{index}")
            outcomes.append("accepted")
        except ServiceError as exc:
            outcomes.append(exc.code)
        finally:
            connection.close()

    threads = [threading.Thread(target=run, args=(i,)) for i in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)

    assert sorted(outcomes) == ["accepted", "already_decided"]
    assert OrgRegistry.objects.count() == 1


# --- Decline and undo -------------------------------------------------------------------------


def test_decline_then_reopen(ops, commit):
    application = apply()
    with commit():
        declined = services.decline_beta_application(ops, application.pk, reason=REASON)
        assert declined["status"] == "declined"
        assert declined["decided_by_email"] == ops.email
        reopened = services.reopen_beta_application(ops, application.pk, reason=REASON)
    assert reopened["status"] == "waiting"
    assert reopened["decided_at"] is None
    assert reopened["decided_by_email"] is None
    assert mail.outbox == []


def test_decisions_out_of_order_are_refused(ops):
    application = apply()
    reopen, decline = services.reopen_beta_application, services.decline_beta_application
    assert refused(reopen, ops, application.pk, reason=REASON) == "not_declined"
    accept(ops, application)
    assert refused(decline, ops, application.pk, reason=REASON) == "already_decided"
    assert refused(reopen, ops, application.pk, reason=REASON) == "not_declined"


# --- Send again -------------------------------------------------------------------------------


def test_resend_replaces_the_invitation_until_the_owner_joins(ops, commit):
    applicant = verified_applicant()
    application = apply()
    resend = services.resend_beta_invite
    assert refused(resend, ops, application.pk, reason=REASON) == "not_accepted"

    with commit():
        accept(ops, application)
    first = latest_link_key("invite/")
    with commit():
        resend(ops, application.pk, reason=REASON)
    second = latest_link_key("invite/")

    assert len(mail.outbox) == 2
    assert refused(accept_invitation, applicant, first) == "invalid_invitation"
    assert accept_invitation(applicant, second).role == Role.OWNER

    listed = services.list_beta_applications("accepted")["results"][0]
    assert listed["organisation"]["owner_joined"] is True
    assert refused(resend, ops, application.pk, reason=REASON) == "owner_joined"


@pytest.mark.parametrize("gone", ["purged", "deleted"])
def test_a_missing_org_does_not_break_the_list(ops, gone):
    application = apply()
    org_id = accept(ops, application)["organisation"]["id"]
    if gone == "purged":
        application.refresh_from_db()
        application.target_org_id = uuid.uuid4()
        application.save(update_fields=["target_org_id"])
    else:
        services.soft_delete_org(ops, org_id, confirm_slug="agency-example", reason=REASON)

    listed = services.list_beta_applications("accepted")["results"][0]
    if gone == "purged":
        assert listed["organisation"] is None
    else:
        assert listed["organisation"]["deleted"] is True
    assert refused(services.resend_beta_invite, ops, application.pk, reason=REASON) == "not_found"


# --- The list and the log ---------------------------------------------------------------------


def test_the_list_filters_counts_and_orders(ops):
    oldest = apply(email="a@x.example")
    newer = apply(email="b@x.example")
    declined = [apply(email=f"d{i}@x.example") for i in range(2)]
    for application in declined:
        services.decline_beta_application(ops, application.pk, reason=REASON)

    waiting = services.list_beta_applications("waiting")
    assert waiting["counts"] == {"waiting": 2, "accepted": 0, "declined": 2}
    assert [r["id"] for r in waiting["results"]] == [oldest.pk, newer.pk]
    newest_first = services.list_beta_applications("declined")["results"]
    assert [r["id"] for r in newest_first] == [declined[1].pk, declined[0].pk]


def test_the_staff_log_never_names_the_applicant(ops):
    first, second = apply(), apply(email="bola@agency.example")
    accept(ops, first)
    services.resend_beta_invite(ops, first.pk, reason=REASON)
    services.decline_beta_application(ops, second.pk, reason=REASON)
    services.reopen_beta_application(ops, second.pk, reason=REASON)

    events = list(StaffAuditEvent.objects.all())
    assert {e.action for e in events if e.target_type == "staff.betaapplication"} == {
        "staff.beta.accepted",
        "staff.beta.invite_resent",
        "staff.beta.declined",
        "staff.beta.reopened",
    }
    org_id = OrgRegistry.objects.get().organisation_id
    assert StaffAuditEvent.objects.get(action="staff.beta.accepted").target_org_id == org_id
    recorded = json.dumps([[e.reason, e.before, e.after] for e in events])
    for private in (EMAIL, "bola@agency.example", NAME):
        assert private not in recorded
