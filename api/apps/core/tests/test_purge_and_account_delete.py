"""Tests for 30-day soft-delete purge (M9-07) and self-serve account deletion (M9-08)."""

import json
from datetime import timedelta

import pytest
from allauth.account.models import EmailAddress
from django.db import DatabaseError, connection, transaction
from django.test import Client
from django.utils import timezone

from apps.core.models import (
    AuditEvent,
    Membership,
    MembershipStatus,
    Organisation,
    Project,
    ProjectMember,
    Role,
    User,
)
from apps.core.purge import purge_org_deleted
from apps.core.services import create_organisation
from apps.core.tenancy import org_scope
from apps.defects import status as defect_status
from apps.defects.models import Defect, DefectReviewState, Retest, RetestOutcome

pytestmark = pytest.mark.django_db


def test_purge_only_removes_rows_soft_deleted_over_30_days_ago():
    owner = User.objects.create_user("purge-owner@example.test", "x" * 14, name="Purge Owner")
    org = create_organisation(owner, "Purge Org", "purge-org")
    now = timezone.now()

    with org_scope(org.pk, owner.pk):
        project = Project.objects.create(org_id=org.pk, key="PRG", name="Purge Project")
        old_bug = defect_status.create_defect(project, owner, title="Expired bug")
        recent_bug = defect_status.create_defect(project, owner, title="Recent deleted bug")
        active_bug = defect_status.create_defect(project, owner, title="Active bug")

        Defect.all_objects.filter(pk=old_bug.pk).update(deleted_at=now - timedelta(days=31))
        Defect.all_objects.filter(pk=recent_bug.pk).update(deleted_at=now - timedelta(days=5))

        removed = purge_org_deleted(org.pk, now=now)

        assert removed.get("defects.Defect") == 1
        assert not Defect.all_objects.filter(pk=old_bug.pk).exists()
        assert Defect.all_objects.filter(pk=recent_bug.pk).exists()
        assert Defect.all_objects.filter(pk=active_bug.pk).exists()


def test_delete_me_anonymizes_account_and_ends_session():
    user = User.objects.create_user("bye@example.test", "x" * 14, name="Leaving User")
    client = Client()
    client.force_login(user)

    res = client.post("/api/me/delete/")
    assert res.status_code == 204

    user.refresh_from_db()
    assert not user.is_active
    assert user.name == ""
    assert user.email.endswith("@deleted.greenlit.invalid")
    assert not user.has_usable_password()
    assert client.get("/api/me/").status_code == 403


def as_app_role():
    """The role the running app uses: it has fewer table privileges than the owner."""
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def _person(email):
    return User.objects.create_user(email, "x" * 14, name=email.split("@")[0])


def _join(org, user, role):
    with org_scope(org.pk):
        return Membership.objects.create(
            org_id=org.pk, user=user, role=role, status=MembershipStatus.ACTIVE
        )


def test_delete_me_leaves_every_organisation_the_person_belongs_to():
    first_owner, second_owner = _person("first@example.test"), _person("second@example.test")
    leaver = _person("leaver@example.test")
    EmailAddress.objects.create(user=leaver, email=leaver.email, verified=True, primary=True)
    first = create_organisation(first_owner, "First Org", "first-org")
    second = create_organisation(second_owner, "Second Org", "second-org")
    _join(first, leaver, Role.QA_ENGINEER)
    _join(second, leaver, Role.DEVELOPER)
    with org_scope(first.pk):
        project = Project.objects.create(org_id=first.pk, key="LEV", name="Leaver Project")
        ProjectMember.objects.create(org_id=first.pk, project=project, user=leaver)

    client = Client()
    client.force_login(leaver)
    as_app_role()
    res = client.post("/api/me/delete/")

    assert res.status_code == 204
    for org in (first, second):
        with org_scope(org.pk):
            assert not Membership.objects.filter(user_id=leaver.pk).exists()
            assert Membership.all_objects.get(user_id=leaver.pk).status == MembershipStatus.REMOVED
            assert not ProjectMember.objects.filter(user_id=leaver.pk).exists()
            assert AuditEvent.objects.filter(action="member.removed").count() == 1
    assert not EmailAddress.objects.filter(user=leaver).exists()
    leaver.refresh_from_db()
    assert not leaver.is_active
    assert leaver.email.endswith("@deleted.greenlit.invalid")


def test_delete_me_is_refused_for_the_only_owner_and_changes_nothing():
    owner, other_owner = _person("sole@example.test"), _person("other@example.test")
    org = create_organisation(owner, "Sole Org", "sole-org")
    elsewhere = create_organisation(other_owner, "Elsewhere", "elsewhere")
    _join(elsewhere, owner, Role.VIEWER)

    client = Client()
    client.force_login(owner)
    as_app_role()
    res = client.post("/api/me/delete/")

    assert res.status_code == 400
    assert res.json()["code"] == "last_owner"
    assert "Sole Org" in res.json()["detail"]
    for where in (org, elsewhere):
        with org_scope(where.pk):
            assert Membership.objects.filter(user_id=owner.pk).count() == 1
    owner.refresh_from_db()
    assert owner.is_active
    assert owner.email == "sole@example.test"


def test_delete_me_is_allowed_when_another_owner_remains():
    owner, co_owner = _person("leaving-owner@example.test"), _person("co-owner@example.test")
    org = create_organisation(owner, "Shared Org", "shared-org")
    _join(org, co_owner, Role.OWNER)

    client = Client()
    client.force_login(owner)
    as_app_role()

    assert client.post("/api/me/delete/").status_code == 204
    with org_scope(org.pk):
        assert Membership.objects.filter(role=Role.OWNER).count() == 1


def _purge_org(slug):
    owner = User.objects.create_user(f"{slug}@example.test", "x" * 14, name=slug)
    org = create_organisation(owner, slug, slug)
    with org_scope(org.pk, owner.pk):
        project = Project.objects.create(org_id=org.pk, key="PRG", name="Purge Project")
    return org, owner, project


def _expire(model, *rows):
    long_ago = timezone.now() - timedelta(days=31)
    model.all_objects.filter(pk__in=[row.pk for row in rows]).update(deleted_at=long_ago)


def test_purge_works_as_the_app_role():
    org, owner, project = _purge_org("app-role-purge")
    with org_scope(org.pk, owner.pk):
        bug = defect_status.create_defect(project, owner, title="Expired bug")
        _expire(Defect, bug)

        as_app_role()

        assert purge_org_deleted(org.pk) == {"defects.Defect": 1}


def _retest(org, owner, project, title):
    bug = defect_status.create_defect(project, owner, title=title)
    retest = Retest.objects.create(
        org_id=org.pk, defect=bug, outcome=RetestOutcome.PASSED, tested_by=owner
    )
    return bug, retest


def test_purge_erases_an_expired_defect_with_its_retests():
    org, owner, project = _purge_org("retest-purge")
    with org_scope(org.pk, owner.pk):
        expired, gone = _retest(org, owner, project, "Expired retested bug")
        recent, kept = _retest(org, owner, project, "Recently deleted retested bug")
        live, also_kept = _retest(org, owner, project, "Live retested bug")
        _expire(Defect, expired)
        Defect.all_objects.filter(pk=recent.pk).update(
            deleted_at=timezone.now() - timedelta(days=5)
        )

        as_app_role()

        assert purge_org_deleted(org.pk) == {"defects.Retest": 1, "defects.Defect": 1}
        assert not Defect.all_objects.filter(pk=expired.pk).exists()
        assert not Retest.all_objects.filter(pk=gone.pk).exists()
        assert Defect.all_objects.filter(pk__in=[recent.pk, live.pk]).count() == 2
        assert Retest.all_objects.filter(pk__in=[kept.pk, also_kept.pk]).count() == 2


def test_the_database_keeps_a_retest_until_its_defect_has_been_deleted_for_30_days():
    org, owner, project = _purge_org("retest-guard")
    with org_scope(org.pk, owner.pk):
        recent, retest = _retest(org, owner, project, "Recently deleted retested bug")
        Defect.all_objects.filter(pk=recent.pk).update(
            deleted_at=timezone.now() - timedelta(days=29)
        )

        as_app_role()

        with pytest.raises(DatabaseError), transaction.atomic():
            Retest.all_objects.filter(pk=retest.pk).delete()
        assert Retest.all_objects.filter(pk=retest.pk).exists()


def test_purge_keeps_expired_rows_that_other_rows_still_point_at():
    org, owner, project = _purge_org("referenced-purge")
    with org_scope(org.pk, owner.pk):
        target = defect_status.create_defect(project, owner, title="Merge target")
        draft = defect_status.create_defect(project, owner, title="Merged draft")
        retest = Retest.objects.create(
            org_id=org.pk, defect=target, outcome=RetestOutcome.FAILED, tested_by=owner
        )
        Defect.objects.filter(pk=draft.pk).update(
            merged_into=target, review_state=DefectReviewState.MERGED
        )
        _expire(Defect, target)
        _expire(Project, project)  # its defects and counters are still there

        as_app_role()

        assert purge_org_deleted(org.pk) == {}
        assert Defect.all_objects.filter(pk=target.pk).exists()
        assert Project.all_objects.filter(pk=project.pk).exists()
        assert Retest.all_objects.filter(pk=retest.pk).exists()  # its defect is staying

        _expire(Defect, draft)

        # The draft goes first; its target follows on the next night's run.
        assert purge_org_deleted(org.pk) == {"defects.Defect": 1}
        assert purge_org_deleted(org.pk) == {"defects.Retest": 1, "defects.Defect": 1}


def test_expired_organisation_purge_erases_retests_of_live_defects():
    # The whole-organisation purge must get past the retest guard (decision 015), which on its
    # own only lets a retest go once its defect has been deleted for 30 days.
    org, owner, project = _purge_org("expired-org-retests")
    with org_scope(org.pk, owner.pk):
        live, retest = _retest(org, owner, project, "Live retested bug")
        Organisation.all_objects.filter(pk=org.pk).update(
            deleted_at=timezone.now() - timedelta(days=31)
        )

        as_app_role()

        removed = purge_org_deleted(org.pk)
        assert removed["defects_retest"] == 1
        assert removed["core.Organisation.purged"] == 1
        assert not Retest.all_objects.filter(pk=retest.pk).exists()
        assert not Defect.all_objects.filter(pk=live.pk).exists()


def test_expired_organisation_purge_ignores_a_cutoff_inside_30_days():
    # The database, not the caller, decides when an organisation is old enough to erase.
    org, owner, project = _purge_org("early-org-purge")
    with org_scope(org.pk, owner.pk):
        Organisation.all_objects.filter(pk=org.pk).update(
            deleted_at=timezone.now() - timedelta(days=10)
        )

        as_app_role()

        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT purge_expired_organisation(%s, %s)", [str(org.pk), timezone.now()]
            )
            assert json.loads(cursor.fetchone()[0]) == {}
        assert Project.all_objects.filter(pk=project.pk).exists()
