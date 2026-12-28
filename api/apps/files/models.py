from django.db import models

from apps.core.models import Project, TenantModel, User


class FileState(models.TextChoices):
    PENDING = "pending"  # upload link issued, bytes not confirmed yet
    SCANNING = "scanning"  # bytes received; identifying and scanning
    AVAILABLE = "available"
    REJECTED = "rejected"  # content is not a type this upload accepts
    INFECTED = "infected"


class StoredFile(TenantModel):
    """One uploaded file (DATA §3 `stored_file`). Never served until `available`."""

    project = models.ForeignKey(Project, on_delete=models.PROTECT, related_name="+")
    kind = models.CharField(max_length=20)  # apps.files.types.KINDS
    original_name = models.CharField(max_length=255)
    storage_key = models.CharField(max_length=200, unique=True)
    declared_mime = models.CharField(max_length=120)
    detected_type = models.CharField(max_length=20, blank=True)  # apps.files.types.TYPES
    size_bytes = models.BigIntegerField()
    sha256 = models.CharField(max_length=64, blank=True)
    state = models.CharField(max_length=20, choices=FileState.choices, default=FileState.PENDING)
    rejection_reason = models.CharField(max_length=200, blank=True)
    available_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["org_id", "state"])]


class IdentityKind(models.TextChoices):
    ORG_LOGO = "org_logo"
    MEMBER_PHOTO = "member_photo"


class IdentityImage(TenantModel):
    """An organisation's logo, or one member's photo in it (`apps.files.identity`).

    Rows are deleted for real, with their file, when an image is replaced or removed.
    """

    kind = models.CharField(max_length=20, choices=IdentityKind.choices)
    user = models.ForeignKey(User, null=True, on_delete=models.PROTECT, related_name="+")
    storage_key = models.CharField(max_length=200, unique=True)
    size_bytes = models.PositiveIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["org_id"], condition=models.Q(kind="org_logo"), name="one_logo_per_org"
            ),
            models.UniqueConstraint(
                fields=["org_id", "user"],
                condition=models.Q(kind="member_photo"),
                name="one_photo_per_member",
            ),
            models.CheckConstraint(
                condition=models.Q(kind="org_logo", user__isnull=True)
                | models.Q(kind="member_photo", user__isnull=False),
                name="identity_image_owner",
            ),
        ]
