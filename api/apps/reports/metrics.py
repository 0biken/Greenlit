"""QA health metrics for a project (M6-09): reminder action rate, retest lag, escaped closures."""

from datetime import timedelta

from django.db.models import Min

from apps.core.models import Project
from apps.defects.models import Defect, DefectReviewState, QaStatus, Retest, TrackerStatus
from apps.inbox.models import Notification


def project_metrics(project: Project) -> dict:
    """Compute M6-09 operational QA metrics for one project."""
    accepted = Defect.objects.filter(project=project, review_state=DefectReviewState.ACCEPTED)

    open_defects = accepted.exclude(tracker_status=TrackerStatus.CLOSED).count()
    awaiting_retest = accepted.filter(
        tracker_status=TrackerStatus.FIXED, qa_status=QaStatus.NOT_RETESTED
    ).count()
    verified_defects = accepted.filter(qa_status=QaStatus.VERIFIED).count()
    escaped_closures = accepted.filter(
        tracker_status=TrackerStatus.CLOSED,
        qa_status__in=(QaStatus.NOT_RETESTED, QaStatus.RETEST_FAILED),
    ).count()

    # Average retest lag (hours from defect.fixed_at to earliest retest)
    first_retests = dict(
        Retest.objects.filter(defect__project=project, defect__fixed_at__isnull=False)
        .values("defect_id")
        .annotate(first_at=Min("created_at"))
        .values_list("defect_id", "first_at")
    )
    lags: list[float] = []
    if first_retests:
        for defect in accepted.filter(pk__in=first_retests.keys(), fixed_at__isnull=False).only(
            "pk", "fixed_at"
        ):
            first_at = first_retests.get(defect.pk)
            if first_at and defect.fixed_at and first_at >= defect.fixed_at:
                lags.append((first_at - defect.fixed_at).total_seconds() / 3600.0)
    avg_retest_lag_hours = round(sum(lags) / len(lags), 1) if lags else None

    # Reminder action rate within 72h: fraction of reminded defects fixed or retested within 72h
    defect_ids = list(accepted.values_list("pk", flat=True))
    reminded = list(
        Notification.objects.filter(target_type="defect", target_id__in=defect_ids)
        .values("target_id")
        .annotate(first_sent=Min("sent_at"))
    )
    reminder_action_rate_72h: float | None = None
    if reminded:
        reminded_map = {row["target_id"]: row["first_sent"] for row in reminded}
        acted = 0
        for defect in accepted.filter(pk__in=reminded_map.keys()).only("pk", "fixed_at"):
            sent_at = reminded_map[defect.pk]
            deadline = sent_at + timedelta(hours=72)
            first_retest = first_retests.get(defect.pk)
            fixed_in_time = bool(defect.fixed_at and sent_at <= defect.fixed_at <= deadline)
            retested_in_time = bool(first_retest and sent_at <= first_retest <= deadline)
            if fixed_in_time or retested_in_time:
                acted += 1
        reminder_action_rate_72h = round((acted / len(reminded)) * 100.0, 1)

    return {
        "open_defects": open_defects,
        "awaiting_retest": awaiting_retest,
        "verified_defects": verified_defects,
        "escaped_closures": escaped_closures,
        "avg_retest_lag_hours": avg_retest_lag_hours,
        "reminder_action_rate_72h": reminder_action_rate_72h,
    }
