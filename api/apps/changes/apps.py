from django.apps import AppConfig


class ChangesConfig(AppConfig):
    name = "apps.changes"
    label = "changes"

    def ready(self) -> None:
        from apps.changes import (
            jobs,  # noqa: F401  (registers the F7 job)
            recommendations,
        )
        from apps.reports.recommend import EXTRA_PROVIDERS

        if recommendations.open_release_tasks not in EXTRA_PROVIDERS:
            EXTRA_PROVIDERS.append(recommendations.open_release_tasks)
