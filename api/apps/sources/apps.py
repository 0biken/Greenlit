from django.apps import AppConfig


class SourcesConfig(AppConfig):
    name = "apps.sources"
    label = "sources"

    def ready(self) -> None:
        from importlib import import_module

        from apps.files.services import WHEN_AVAILABLE
        from apps.sources import jobs

        import_module("apps.sources.importing")  # registers the report import job
        WHEN_AVAILABLE.append(jobs.file_became_available)
