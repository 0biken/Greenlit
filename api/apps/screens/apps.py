from django.apps import AppConfig


class ScreensConfig(AppConfig):
    name = "apps.screens"
    label = "screens"

    def ready(self) -> None:
        from apps.files.services import WHEN_AVAILABLE
        from apps.screens import jobs  # registers the screen jobs

        WHEN_AVAILABLE.append(jobs.file_became_available)
