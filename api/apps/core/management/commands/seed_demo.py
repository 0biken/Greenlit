"""Seed a hosted demo organisation with realistic test data (Backlog P1-3).

Creates the ``Greenlit Demo`` organisation with:
- A project (``DEMO``) containing a PRD source document, requirements, an approved plan,
  and a test run with failures;
- Bugs: one ``Needs triage`` bug filed from a screenshot, and one fixed bug awaiting retest;
- A screenshot set (with a screenshot ready for ideas);
- A change request (``CR-1``) with tasks;
- A release (``1.2.0``) with a drafted release report.

Uses test data only. Safe to run repeatedly; pass ``--reset`` to recreate the demo project
cleanly (for nightly demo resets). Run with the ``greenlit_owner`` role.
"""

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.changes import services as changes
from apps.changes.models import ChangeRequest, TaskKind
from apps.core.choices import Priority
from apps.core.management.commands import _seed_records as records
from apps.core.management.commands.seed import _ensure_user, _org_id
from apps.core.models import (
    Membership,
    MembershipStatus,
    Project,
    ProjectMember,
    Role,
)
from apps.core.tenancy import org_scope
from apps.defects import reporting, status
from apps.plans import services as plans
from apps.reports import facts as report_facts
from apps.reports import services as reports
from apps.requirements.services import create_requirement
from apps.runs import services as runs
from apps.runs.models import CaseResult, Outcome, Release
from apps.screens import services as screens
from apps.sources import services as sources

DEMO_ORG = {"name": "Greenlit Demo", "slug": "greenlit-demo", "domain": "demo.greenlit.test"}
DEMO_MEMBERS = [
    ("pm", "Chidi Obi", Role.PM),
    ("lead", "Ngozi Eze", Role.QA_LEAD),
    ("qa", "Ada Okafor", Role.QA_ENGINEER),
    ("dev", "Femi Adeyemi", Role.DEVELOPER),
]
DEMO_PASSWORD = "demo-password-2026"  # noqa: S105 - public demo test data only

SAMPLE_PRD = """\
# Demo Checkout v1.2 PRD

1. Customers must be able to pay by card with 3-D Secure confirmation.
2. Customers must be able to apply a valid discount code before payment.
3. Failed card payments must keep the basket intact and show a clear retry message.
4. Order confirmation emails must display the chosen delivery date.
"""


def _seed_demo_project(project: Project, pm, lead, qa, dev) -> bool:
    if Release.objects.filter(project=project, name="1.2.0").exists():
        return False

    # 1. PRD source document + requirements
    sources.create_from_text(
        project,
        pm,
        title="Checkout v1.2 PRD",
        text=SAMPLE_PRD,
    )
    req_card = create_requirement(
        project,
        lead,
        title="Card payment with 3-D Secure",
        text="Customers must be able to pay by card with 3-D Secure confirmation.",
        priority=Priority.CRITICAL,
    )
    req_discount = create_requirement(
        project,
        lead,
        title="Discount codes",
        text="Customers must be able to apply a valid discount code before payment.",
        priority=Priority.HIGH,
    )
    req_retry = create_requirement(
        project,
        lead,
        title="Retry preserves basket",
        text="Failed card payments must keep the basket intact and show a clear retry message.",
        priority=Priority.HIGH,
    )

    # 2. Approved test plan
    plan = plans.create_plan(project, lead, title="Checkout regression")
    draft = plans.draft_of(plan)
    plans.add_case(
        draft,
        lead,
        title="Pay by card with a valid 3-D Secure challenge",
        steps=["Open basket", "Select card payment", "Complete 3-D Secure challenge"],
        expected="Order is placed and confirmation shows the order number.",
        requirements=[req_card],
    )
    plans.add_case(
        draft,
        lead,
        title="Card payment timeout keeps basket intact",
        steps=["Start card checkout", "Simulate gateway timeout", "Observe error state"],
        expected="Shopper sees a retry message and the basket items remain.",
        requirements=[req_retry],
    )
    plans.add_case(
        draft,
        lead,
        title="Apply discount code SAVE10",
        steps=["Add item to basket", "Apply code SAVE10"],
        expected="Basket total decreases by 10%.",
        requirements=[req_discount],
    )
    version = plans.approve(draft, lead)

    # 3. Release + test run with failures
    release = runs.create_release(project, pm, name="1.2.0")
    run = runs.start_run(release, version, qa, build="1.2.0-rc1", environment="staging")
    results = list(CaseResult.objects.filter(run=run).order_by("created_at"))
    runs.record_result(results[0], qa, Outcome.PASSED)
    runs.record_result(
        results[1], qa, Outcome.FAILED, note="Spinner timed out and cleared the basket."
    )
    runs.record_result(results[2], qa, Outcome.FAILED, note="SAVE10 did not reduce total.")

    # 4. Bugs: one fixed awaiting retest, and one Needs triage filed from a screenshot
    fixed_shot = records._screenshot(project, "discount-total-mismatch.png")
    fixed_bug = status.create_defect(
        project,
        qa,
        title="Cart total ignores discount code SAVE10",
        actual="Total stayed at 100% after applying SAVE10.",
        expected="Total decreases by 10%.",
        severity=Priority.HIGH,
        release=release,
        found_in_result=results[2],
        evidence_file_ids=[fixed_shot.pk],
    )
    status.set_tracker_status(fixed_bug, dev, "fixed")

    triage_shot = records._screenshot(project, "payment-timeout-spinner.png")
    reporting.report_bug(
        project,
        qa,
        note="Card checkout spinner hangs for 40 seconds and empties the basket on timeout.",
        evidence_file_ids=[triage_shot.pk],
        release=release,
        found_in_result=results[1],
    )

    # 5. Screenshot set (F3)
    screen_file = records._screenshot(project, "checkout-summary-screen.png")
    screens.create_set(project, qa, title="Checkout summary flow", file_ids=[screen_file.pk])

    # 6. Change request (CR-1) with a task
    if not ChangeRequest.objects.filter(project=project).exists():
        change = changes.raise_change(
            project,
            pm,
            title="Show delivery date on checkout summary before payment",
            description=(
                "Customers need to see the estimated delivery date on the final checkout screen "
                "before confirming card payment."
            ),
            release=release,
        )
        changes.add_task(
            change,
            lead,
            kind=TaskKind.WRITE_CASE,
            title="Verify estimated delivery date appears before payment",
            detail="Add regression coverage for the checkout summary screen.",
        )

    # 7. Drafted release report
    computed = report_facts.build_facts(release)
    body = reports.report_body(computed)
    reports.save_draft(
        release,
        lead,
        body,
        facts=computed,
        origin="human",
    )
    return True


class Command(BaseCommand):
    help = "Seeds the hosted demo organisation (Backlog P1-3). Uses test data only."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Delete and recreate the demo project before seeding (for nightly resets).",
        )
        parser.add_argument(
            "--password",
            default=DEMO_PASSWORD,
            help="Password for the demo accounts (defaults to the public demo password).",
        )

    def handle(self, *args, **options):
        password = options["password"]
        reset = options["reset"]
        domain = DEMO_ORG["domain"]

        self.stdout.write("Seeding Greenlit Demo organisation...")
        with transaction.atomic():
            owner = _ensure_user(f"owner@{domain}", "Demo Owner", password=password)
            org_id = _org_id(owner, DEMO_ORG["name"], DEMO_ORG["slug"])
            if not org_id:
                self.stderr.write("Could not create or locate the demo organisation.")
                return

            with org_scope(org_id, owner.pk):
                Membership.objects.get_or_create(
                    org_id=org_id,
                    user=owner,
                    defaults={"role": Role.OWNER, "status": MembershipStatus.ACTIVE},
                )
                people = {"owner": owner}
                for local, name, role in DEMO_MEMBERS:
                    user = _ensure_user(f"{local}@{domain}", name, password=password)
                    people[local] = user
                    Membership.objects.get_or_create(
                        org_id=org_id,
                        user=user,
                        defaults={"role": role, "status": MembershipStatus.ACTIVE},
                    )

                if reset:
                    Project.objects.filter(org_id=org_id, key="DEMO").delete()

                project, _ = Project.objects.get_or_create(
                    org_id=org_id,
                    key="DEMO",
                    defaults={"name": "Demo Checkout", "client_name": "Greenlit Demo"},
                )
                for local, user in people.items():
                    if local == "owner":
                        continue
                    ProjectMember.objects.get_or_create(org_id=org_id, project=project, user=user)

                created = _seed_demo_project(
                    project,
                    people["pm"],
                    people["lead"],
                    people["qa"],
                    people["dev"],
                )

        if created:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Demo organisation ready at {settings.FRONTEND_URL} "
                    f"(sign in as owner@{domain} or lead@{domain})."
                )
            )
        else:
            self.stdout.write("Demo project already seeded (pass --reset to recreate it).")
