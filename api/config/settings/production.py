from .base import *  # noqa: F403

MAILERS = {
    "default": {
        "BACKEND": "anymail.backends.brevo.EmailBackend",
    }
}
ANYMAIL = {
    "BREVO_API_KEY": env("BREVO_API_KEY", default=""),  # noqa: F405
}
BREVO_WEBHOOK_SECRET = env("BREVO_WEBHOOK_SECRET", default="")  # noqa: F405
if BREVO_WEBHOOK_SECRET:
    ANYMAIL["WEBHOOK_SECRET"] = BREVO_WEBHOOK_SECRET
DEFAULT_FROM_EMAIL = env(  # noqa: F405
    "DEFAULT_FROM_EMAIL", default="Greenlit <no-reply@example.com>"
)

DEBUG = False
CELERY_TASK_ALWAYS_EAGER = False
STATIC_ROOT = BASE_DIR / "staticfiles"  # noqa: F405
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}

# Serve collected Django admin static assets directly from Gunicorn (needed on Render).
MIDDLEWARE = [
    MIDDLEWARE[0],  # noqa: F405
    "whitenoise.middleware.WhiteNoiseMiddleware",
    *MIDDLEWARE[1:],  # noqa: F405
]

SECURE_SSL_REDIRECT = True
# The platform healthcheck calls the container over plain HTTP with no X-Forwarded-Proto, so it
# would be redirected (301) and never pass. Only the health endpoint is exempt.
SECURE_REDIRECT_EXEMPT = [r"^api/health/$"]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_HSTS_SECONDS = 63072000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
