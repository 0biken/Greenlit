"""Screens of the app under test and what the AI read from them (FR-SHOT-01 to 04, AI F3;
DATA §3 `screen`, `screen_idea`, `user_flow`).

A screenshot set is a `SourceDocument` of kind `screenshot_set`. Each image in it is a `Screen`;
F3 suggests `ScreenIdea`s for each screen and `UserFlow`s across the set. Ideas are drafts: a
person accepts them, and an accepted idea or a whole flow becomes draft test cases in a plan.
"""

from django.db import models

from apps.core.models import TenantModel
from apps.files.models import StoredFile
from apps.sources.models import SourceDocument


class Screen(TenantModel):
    source = models.ForeignKey(SourceDocument, on_delete=models.PROTECT, related_name="screens")
    file = models.ForeignKey(StoredFile, on_delete=models.PROTECT, related_name="+")
    position = models.PositiveIntegerField()  # 1-based order in the set; "S1" in prompts
    name = models.CharField(max_length=120)
    purpose = models.CharField(max_length=300, blank=True)  # what F3 says the screen is for
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position"]

    @property
    def label(self) -> str:
        return f"S{self.position}"


class IdeaKind(models.TextChoices):
    HAPPY = "happy"
    VALIDATION = "validation"
    EMPTY = "empty"
    ERROR = "error"
    LOADING = "loading"
    LONG_CONTENT = "long_content"
    NAVIGATION = "navigation"


class IdeaState(models.TextChoices):
    DRAFT = "draft"
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    USED = "used"  # turned into a draft test case


class ScreenIdea(TenantModel):
    screen = models.ForeignKey(Screen, on_delete=models.PROTECT, related_name="ideas")
    title = models.CharField(max_length=120)
    kind = models.CharField(max_length=20, choices=IdeaKind.choices)
    steps = models.JSONField(default=list)
    expected = models.TextField()
    region = models.JSONField(null=True, blank=True)  # {x, y, width, height}, 0 to 1
    assumption = models.BooleanField(default=False)  # depends on what the image cannot show
    state = models.CharField(max_length=10, choices=IdeaState.choices, default=IdeaState.DRAFT)
    reject_reason = models.CharField(max_length=300, blank=True)
    case_revision_id = models.UUIDField(null=True, blank=True)  # the case it became
    call_id = models.UUIDField(null=True, blank=True)


class UserFlow(TenantModel):
    source = models.ForeignKey(SourceDocument, on_delete=models.PROTECT, related_name="flows")
    name = models.CharField(max_length=120)
    steps = models.JSONField(default=list)  # [{"screen_id": uuid, "action": "..."}]
    call_id = models.UUIDField(null=True, blank=True)
