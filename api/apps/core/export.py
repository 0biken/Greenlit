"""The organisation export: every record and every file, in one zip (M9-08, PRD §9).

    records/<table>.json   every row of every table that belongs to the organisation
    people.json            who the user IDs in those rows are
    files/<PROJECT>/...    every available upload
    images/...             the organisation's logo and its members' photos

It is built by a background job, because an organisation can hold gigabytes, and kept in object
storage for `KEEP_DAYS` days. Tables are found from the models, so a new one is exported without
anyone remembering to add it.
"""

import json
import tempfile
import zipfile
from datetime import timedelta
from io import TextIOWrapper
from typing import IO, Any

from django.apps import apps
from django.core.serializers.json import DjangoJSONEncoder
from django.db.models import Model
from django.utils import timezone

from apps.core.jobs import IN_HAND, enqueue, job_handler
from apps.core.models import AuditEvent, Job, JobState, Organisation, TenantModel, User
from apps.files.models import FileState, IdentityImage, StoredFile
from apps.files.storage import get_storage, safe_filename

KIND = "org_export"
KEEP_DAYS = 7
# Credentials and storage addresses are of no use to the customer and could be misused.
HIDDEN_FIELDS = {"token_hash", "storage_key"}

README = """Greenlit export of {name}, {at}

records/    One JSON file per kind of record, each a list of rows. A column ending in _id is the
            id of a row in another file, or of a person in people.json. display_no 4 is shown in
            Greenlit as REQ-4, TP-4, TC-4, RUN-4, EV-4, BUG-4, RPT-4 or CR-4.
            A row with deleted_at set had been deleted or discarded.
people.json The people those records mention.
files/      Uploaded files, by project. Each name starts with the id of its row in
            records/files_storedfile.json.
images/     The organisation's logo and people's photos, named by the id of their row in
            records/files_identityimage.json.

records/core_auditevent.json is the complete audit log.
"""


def exported_models() -> list[type[Model]]:
    """Every tenant table except the job queue, which holds no customer records."""
    tenant = [m for m in apps.get_models() if issubclass(m, TenantModel) and m is not Job]
    return sorted([*tenant, AuditEvent], key=lambda m: m._meta.db_table)


def storage_key(job: Job) -> str:
    return f"{job.org_id}/exports/{job.pk}.zip"


def latest(org_id) -> Job | None:
    return Job.objects.filter(org_id=org_id, kind=KIND).order_by("-created_at").first()


def start(org: Organisation, user) -> tuple[Job, bool]:
    """Begin an export. While one is being prepared, that one is returned instead of a second;
    the flag says whether a new one was started."""
    # Held to the end of the transaction, so two clicks cannot start two.
    Organisation.objects.select_for_update().get(pk=org.pk)
    job = latest(org.pk)
    if job is not None and job.state in IN_HAND:
        return job, False
    return enqueue(KIND, org_id=org.pk, user=user), True


def ready(job: Job | None) -> bool:
    return job is not None and job.state == JobState.SUCCEEDED


def expires_at(job: Job):
    return job.finished_at + timedelta(days=KEEP_DAYS) if job.finished_at else None


def download_url(org: Organisation, job: Job) -> str:
    made = job.finished_at or timezone.now()
    name = f"greenlit-{org.slug}-{made:%Y-%m-%d}.zip"
    return get_storage().download_url(storage_key(job), name, "application/zip")


@job_handler(KIND, max_retries=2)
def build_export(job: Job) -> None:
    org = Organisation.objects.get(pk=job.org_id)
    with tempfile.TemporaryFile() as handle:
        _write_zip(job, org, handle)
        handle.seek(0)
        get_storage().put_file(storage_key(job), handle)
    # One export at a time is kept: the newest.
    _forget(Job.objects.filter(org_id=org.pk, kind=KIND).exclude(pk=job.pk))


def _write_zip(job: Job, org: Organisation, handle: IO[bytes]) -> None:
    models = exported_models()
    files = StoredFile.all_objects.filter(org_id=org.pk, state=FileState.AVAILABLE)
    images = IdentityImage.all_objects.filter(org_id=org.pk)
    total = len(models) + files.count() + images.count()
    done = 0
    people: set = set()
    with zipfile.ZipFile(handle, "w", zipfile.ZIP_DEFLATED) as archive:
        for model in models:
            job.set_progress(done, total, "Collecting records")  # type: ignore[attr-defined]
            _write_rows(archive, model, org.pk, people)
            done += 1

        missing = []
        rows = files.values_list("pk", "original_name", "storage_key", "project__key")
        for pk, name, key, project in rows.order_by("project__key", "created_at"):
            job.set_progress(done, total, "Adding files")  # type: ignore[attr-defined]
            if not _write_file(archive, f"files/{project}/{pk}-{safe_filename(name)}", key):
                missing.append(str(pk))
            done += 1

        for pk, kind, key in images.values_list("pk", "kind", "storage_key").order_by("created_at"):
            job.set_progress(done, total, "Adding files")  # type: ignore[attr-defined]
            if not _write_file(archive, f"images/{kind}-{pk}.webp", key):
                missing.append(str(pk))
            done += 1

        named = User.objects.filter(pk__in=people).order_by("email").values("id", "name", "email")
        archive.writestr("people.json", _json(list(named)))
        note = README.format(name=org.name, at=f"{timezone.now():%d %B %Y %H:%M} UTC")
        if missing:
            note += "\nThese files could not be read from storage: " + ", ".join(missing) + "\n"
        archive.writestr("README.txt", note)
    job.set_progress(total, total, "Ready")  # type: ignore[attr-defined]


def _write_rows(archive: zipfile.ZipFile, model: Any, org_id, people: set) -> None:
    """Write one table a row at a time, so a large one is never held in memory."""
    fields = [f for f in model._meta.concrete_fields if f.name not in HIDDEN_FIELDS]
    person_columns = [f.attname for f in fields if f.related_model is User]
    manager = getattr(model, "all_objects", model.objects)
    rows = manager.filter(org_id=org_id).order_by("pk").values(*[f.attname for f in fields])
    path = f"records/{model._meta.db_table}.json"
    with archive.open(path, "w", force_zip64=True) as raw, TextIOWrapper(raw, "utf-8") as out:
        out.write("[")
        for i, row in enumerate(rows.iterator(chunk_size=500)):
            people.update(row[column] for column in person_columns if row[column])
            out.write((",\n" if i else "\n") + _json(row))
        out.write("\n]\n")


def _json(value) -> str:
    return json.dumps(value, cls=DjangoJSONEncoder, ensure_ascii=False)


def _write_file(archive: zipfile.ZipFile, path: str, key: str) -> bool:
    storage = get_storage()
    if not storage.exists(key):
        return False
    entry = zipfile.ZipInfo(path, timezone.now().timetuple()[:6])
    entry.compress_type = zipfile.ZIP_STORED  # images, video and PDFs are compressed already
    with storage.open(key) as source, archive.open(entry, "w", force_zip64=True) as out:
        while chunk := source.read(1024 * 1024):
            out.write(chunk)
    return True


def _forget(jobs) -> int:
    count = 0
    for job in jobs:
        get_storage().delete(storage_key(job))
        job.delete()
        count += 1
    return count


def remove_expired(org_id) -> int:
    """Delete exports older than `KEEP_DAYS`. Run by the nightly purge."""
    cutoff = timezone.now() - timedelta(days=KEEP_DAYS)
    old = Job.objects.filter(org_id=org_id, kind=KIND, created_at__lte=cutoff)
    return _forget(old.exclude(state__in=IN_HAND))


def all_keys(org_id) -> list[str]:
    """Where every export of an organisation may be stored, for when it is erased."""
    return [storage_key(j) for j in Job.all_objects.filter(org_id=org_id, kind=KIND)]
