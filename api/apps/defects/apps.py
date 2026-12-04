from django.apps import AppConfig


class DefectsConfig(AppConfig):
    name = "apps.defects"
    label = "defects"

    def ready(self) -> None:
        from apps.defects import jobs  # registers the F6 job
        from apps.files.services import WHEN_AVAILABLE

        WHEN_AVAILABLE.append(jobs.file_became_available)
