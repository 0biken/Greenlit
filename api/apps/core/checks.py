from django.conf import settings
from django.core.checks import Error, Warning, register


@register()
def field_encryption_keys_set(app_configs, **kwargs):
    """Outside development, TOTP secrets must be encrypted with a real key, not one derived from
    SECRET_KEY (apps/core/auth_adapter.py)."""
    if not settings.DEBUG and not any(k.strip() for k in settings.FIELD_ENCRYPTION_KEYS):
        return [
            Error(
                "FIELD_ENCRYPTION_KEYS is not set.",
                hint='Generate one with: python -c "from cryptography.fernet import Fernet; '
                'print(Fernet.generate_key().decode())"',
                id="greenlit.E001",
            )
        ]
    return []


@register()
def production_file_handling(app_configs, **kwargs):
    """Outside development, uploads should be scanned by ClamAV and must be kept in object storage.

    The stub scanner is a warning, not an error, so a deployment without ClamAV can still boot
    (uploads are then only checked against the EICAR test file). Run ClamAV before real users."""
    if settings.DEBUG:
        return []
    errors = []
    if settings.MALWARE_SCANNER != "clamav":
        errors.append(
            Warning(
                "MALWARE_SCANNER is not 'clamav': uploaded files are not virus-scanned.",
                hint="The stub scanner only recognises the EICAR test file.",
                id="greenlit.W002",
            )
        )
    if settings.FILE_STORAGE_BACKEND != "s3":
        errors.append(
            Error(
                "FILE_STORAGE_BACKEND must be 's3' outside development.",
                hint="Local storage keeps files on the web server's disk.",
                id="greenlit.E003",
            )
        )
    return errors
