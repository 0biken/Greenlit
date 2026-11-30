from django.apps import AppConfig


class ChangesConfig(AppConfig):
    name = "apps.changes"
    label = "changes"

    def ready(self) -> None:
        from apps.changes import jobs  # noqa: F401  (registers the F7 job)
