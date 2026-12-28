"""Organisation logos and member photos (UI-6): what is accepted, what is kept, and who sees it."""

import io
import json
import struct
import zlib

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import DatabaseError, connection, transaction
from django.test import Client
from django.test.client import BOUNDARY, MULTIPART_CONTENT, encode_multipart
from PIL import Image

from apps.core.models import AuditEvent, Membership, MembershipStatus, Role, User
from apps.core.services import create_organisation
from apps.core.tenancy import org_scope
from apps.files import identity, scanner
from apps.files.models import IdentityImage, IdentityKind
from apps.files.scanner import TEST_MARKER
from apps.files.storage import get_storage

pytestmark = pytest.mark.django_db

LOGO, PHOTO = "/api/org/logo/", "/api/org/my-photo/"


def picture(fmt="PNG", size=(400, 300), colour=(200, 30, 30), mode="RGB", **save) -> bytes:
    out = io.BytesIO()
    Image.new(mode, size, colour).save(out, format=fmt, **save)
    return out.getvalue()


def huge_png(width: int, height: int) -> bytes:
    """A few bytes that claim to be an enormous picture."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
        )

    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(b"\x00" * 1000))
        + chunk(b"IEND", b"")
    )


@pytest.fixture
def real_cache(settings):
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
    from django.core.cache import cache

    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def org():
    owner = User.objects.create_user("owner@id.example", "x" * 14, name="Olu Owner")
    org = create_organisation(owner, "Identity Org", "identity-org")
    org.owner = owner
    return org


def join(org, email, role=Role.QA_ENGINEER):
    user = User.objects.create_user(email, "x" * 14, name=email.split("@")[0])
    with org_scope(org.pk):
        Membership.objects.create(
            org_id=org.pk, user=user, role=role, status=MembershipStatus.ACTIVE
        )
    return user


def as_app_role():
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL ROLE greenlit_app")


def client_for(user, org):
    client = Client(headers={"X-Org": org.slug})
    client.force_login(user)
    return client


def put(client, url, data: bytes, name="picture.png"):
    body = encode_multipart(BOUNDARY, {"image": SimpleUploadedFile(name, data)})
    return client.put(url, data=body, content_type=MULTIPART_CONTENT)


def rows(org):
    with org_scope(org.pk):
        return list(IdentityImage.all_objects.all())


def stored(row) -> bytes:
    with get_storage().open(row.storage_key) as handle:
        return handle.read()


# --- What is accepted and what is kept ---------------------------------------------------------


@pytest.mark.parametrize("fmt", ["PNG", "JPEG", "WEBP"])
def test_png_jpeg_and_webp_become_a_square_webp(org, fmt):
    as_app_role()
    response = put(client_for(org.owner, org), LOGO, picture(fmt))
    assert response.status_code == 200, response.content
    (row,) = rows(org)
    assert row.kind == IdentityKind.ORG_LOGO and row.user_id is None
    assert row.storage_key == f"{org.pk}/identity/{row.pk}.webp"
    data = stored(row)
    assert row.size_bytes == len(data)
    with Image.open(io.BytesIO(data)) as image:
        assert (image.format, image.size) == ("WEBP", (256, 256))


def test_nothing_hidden_in_a_photo_is_kept(org):
    exif = Image.Exif()
    exif[0x010F] = "SecretCamera"
    exif.get_ifd(0x8825)[1] = "N"  # GPS
    original = picture("JPEG", exif=exif, icc_profile=b"SecretProfile", comment=b"SecretComment")
    assert b"SecretCamera" in original
    as_app_role()
    assert put(client_for(org.owner, org), PHOTO, original).status_code == 200
    data = stored(rows(org)[0])
    assert b"Secret" not in data
    for chunk in (b"EXIF", b"XMP ", b"ICCP"):
        assert chunk not in data


def test_a_sideways_phone_photo_is_turned_upright(org):
    exif = Image.Exif()
    exif[0x0112] = 6  # the camera was on its side: show it turned a quarter clockwise
    out = io.BytesIO()
    image = Image.new("RGB", (400, 400), (255, 0, 0))
    image.paste((0, 0, 255), (0, 200, 400, 400))  # as stored: red above blue
    image.save(out, "JPEG", exif=exif)
    as_app_role()
    assert put(client_for(org.owner, org), PHOTO, out.getvalue()).status_code == 200
    with Image.open(io.BytesIO(stored(rows(org)[0]))) as kept:
        left, right = (kept.convert("RGB").getpixel((x, 128)) for x in (30, 226))
    assert left[2] > 200 and left[0] < 60
    assert right[0] > 200 and right[2] < 60


@pytest.mark.parametrize(
    "mode,colour", [("RGBA", (10, 20, 30, 0)), ("L", 90), ("P", 3), ("I;16", 9000), ("LA", (5, 0))]
)
def test_unusual_colour_modes_are_accepted(org, mode, colour):
    as_app_role()
    data = picture("PNG", mode=mode, colour=colour)
    assert put(client_for(org.owner, org), LOGO, data).status_code == 200
    with Image.open(io.BytesIO(stored(rows(org)[0]))) as kept:
        transparent = kept.convert("RGBA").getpixel((128, 128))[3] == 0
    assert transparent == (mode in ("RGBA", "LA"))


@pytest.mark.parametrize(
    "name,data",
    [
        ("logo.svg", b"<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>"),
        ("logo.gif", picture("GIF")),
        ("page.png", b"<!DOCTYPE html><script>alert(1)</script>"),
        ("renamed.png", b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"),
        ("bitmap.png", picture("BMP")),
        ("tiff.jpg", picture("TIFF")),
        ("broken.png", picture("PNG")[:60]),
        ("signature-only.jpg", b"\xff\xd8\xff\xe0" + b"\x00" * 40),
        ("empty.png", b""),
    ],
    ids=lambda value: value if isinstance(value, str) else "",
)
def test_anything_else_is_refused_and_nothing_is_kept(org, name, data):
    as_app_role()
    response = put(client_for(org.owner, org), LOGO, data, name)
    assert response.status_code == 400
    assert response.json()["detail"], response.content
    assert rows(org) == []


def test_a_file_over_5_mb_is_refused(org):
    as_app_role()
    data = picture() + b"\x00" * (5 * 1024 * 1024)
    response = put(client_for(org.owner, org), LOGO, data)
    assert response.status_code == 400
    assert response.json()["code"] == "too_large"
    assert "5 MB" in response.json()["detail"]


def test_a_much_larger_request_is_refused_without_reading_it(org, monkeypatch):
    def fail(*args, **kwargs):
        raise AssertionError("the upload was read")

    monkeypatch.setattr("rest_framework.parsers.MultiPartParser.parse", fail)
    as_app_role()
    response = put(client_for(org.owner, org), LOGO, b"\x00" * (6 * 1024 * 1024))
    assert response.status_code == 400
    assert response.json()["code"] == "too_large"


@pytest.mark.parametrize("size", [(8000, 5001), (30000, 30000)])
def test_a_small_file_that_opens_into_a_huge_picture_is_refused_before_decoding(
    org, size, monkeypatch
):
    def fail(*args, **kwargs):
        raise AssertionError("the picture was decoded")

    monkeypatch.setattr("PIL.ImageFile.ImageFile.load", fail)
    as_app_role()
    response = put(client_for(org.owner, org), LOGO, huge_png(*size))
    assert response.status_code == 400
    assert response.json()["code"] == "too_many_pixels"
    assert rows(org) == []


def test_malware_is_refused(org):
    as_app_role()
    response = put(client_for(org.owner, org), LOGO, picture() + TEST_MARKER)
    assert response.status_code == 400
    assert response.json()["code"] == "infected"
    assert rows(org) == []


def test_with_the_scanner_down_nothing_is_kept(org, monkeypatch):
    def down(_file):
        raise scanner.ScannerUnavailable("down")

    monkeypatch.setattr(scanner, "is_infected", down)
    as_app_role()
    response = put(client_for(org.owner, org), LOGO, picture())
    assert response.status_code == 503
    assert response.json()["code"] == "scanner_unavailable"
    assert rows(org) == []


def test_a_request_without_a_picture_says_so(org):
    as_app_role()
    client = client_for(org.owner, org)
    response = client.put(
        LOGO, data=encode_multipart(BOUNDARY, {"other": "x"}), content_type=MULTIPART_CONTENT
    )
    assert response.status_code == 400
    assert response.json()["code"] == "missing"


# --- Replacing and removing --------------------------------------------------------------------


def test_replacing_a_logo_deletes_the_old_file(org, django_capture_on_commit_callbacks):
    as_app_role()
    client = client_for(org.owner, org)
    assert put(client, LOGO, picture()).status_code == 200
    (old,) = rows(org)
    with django_capture_on_commit_callbacks(execute=True):
        assert put(client, LOGO, picture(colour=(0, 0, 255))).status_code == 200
    (new,) = rows(org)
    assert new.pk != old.pk
    assert not get_storage().exists(old.storage_key)
    assert get_storage().exists(new.storage_key)


def test_a_failed_replacement_keeps_the_old_logo(org, django_capture_on_commit_callbacks):
    as_app_role()
    client = client_for(org.owner, org)
    put(client, LOGO, picture())
    (old,) = rows(org)
    with django_capture_on_commit_callbacks(execute=True):
        assert put(client, LOGO, b"not a picture").status_code == 400
    assert [r.pk for r in rows(org)] == [old.pk]
    assert get_storage().exists(old.storage_key)


def test_removing_is_safe_to_repeat(org, django_capture_on_commit_callbacks):
    as_app_role()
    client = client_for(org.owner, org)
    put(client, PHOTO, picture())
    (row,) = rows(org)
    with django_capture_on_commit_callbacks(execute=True):
        assert client.delete(PHOTO).status_code == 204
        assert client.delete(PHOTO).status_code == 204
    assert rows(org) == []
    assert not get_storage().exists(row.storage_key)
    with org_scope(org.pk):
        assert AuditEvent.objects.filter(action="member.photo_removed").count() == 1


def test_the_audit_log_names_ids_only(org):
    as_app_role()
    client = client_for(org.owner, org)
    put(client, LOGO, picture(), "salary-review.png")
    with org_scope(org.pk):
        event = AuditEvent.objects.get(action="organisation.logo_set")
    assert event.actor_id == org.owner.pk
    assert event.after == {"image": str(rows(org)[0].pk)}
    assert "salary" not in json.dumps([event.before, event.after])


def test_the_database_allows_one_logo_and_one_photo_each(org):
    with org_scope(org.pk):
        for kind, user in ((IdentityKind.ORG_LOGO, None), (IdentityKind.MEMBER_PHOTO, org.owner)):
            fields = {"org_id": org.pk, "kind": kind, "user": user, "size_bytes": 1}
            IdentityImage.objects.create(storage_key=f"{kind}-1", **fields)
            with pytest.raises(DatabaseError), transaction.atomic():
                IdentityImage.objects.create(storage_key=f"{kind}-2", **fields)
        with pytest.raises(DatabaseError), transaction.atomic():  # a photo is always someone's
            IdentityImage.objects.create(
                org_id=org.pk, kind=IdentityKind.MEMBER_PHOTO, storage_key="x", size_bytes=1
            )


# --- Who sees them -----------------------------------------------------------------------------


def test_the_links_show_the_picture_and_are_signed(org):
    as_app_role()
    client = client_for(org.owner, org)
    assert client.get("/api/org/").json()["logo_url"] is None
    logo = put(client, LOGO, picture()).json()["logo_url"]
    photo = put(client, PHOTO, picture()).json()["photo_url"]
    assert logo and photo
    body = client.get("/api/org/").json()
    assert body["logo_url"] and body["photo_url"]
    response = Client().get(body["logo_url"])
    assert response.status_code == 200
    assert response["Content-Type"] == "image/webp"
    assert response["X-Content-Type-Options"] == "nosniff"
    assert Client().get(body["logo_url"][:-3] + "xx/").status_code == 403


def test_members_show_each_persons_own_photo(org):
    tester = join(org, "tester@id.example")
    as_app_role()
    put(client_for(tester, org), PHOTO, picture())
    people = {m["name"]: m for m in client_for(org.owner, org).get("/api/members/").json()}
    assert people["tester"]["photo_url"]
    assert people["Olu Owner"]["photo_url"] is None


def test_the_members_list_does_not_ask_the_database_once_per_person(org, django_assert_num_queries):
    from django.test.utils import CaptureQueriesContext

    client = client_for(org.owner, org)
    client.get("/api/members/")
    with CaptureQueriesContext(connection) as few:
        client.get("/api/members/")
    before = len(few)  # read now: the next request clears the log
    assert before
    for n in range(5):
        user = join(org, f"extra{n}@id.example")
        put(client_for(user, org), PHOTO, picture())
    with django_assert_num_queries(before):
        client.get("/api/members/")


def test_a_photo_stays_in_the_organisation_it_was_added_to(org):
    other_owner = User.objects.create_user("other@id.example", "x" * 14, name="Other")
    other = create_organisation(other_owner, "Other Org", "other-org")
    with org_scope(other.pk):
        Membership.objects.create(
            org_id=other.pk, user=org.owner, role=Role.VIEWER, status=MembershipStatus.ACTIVE
        )
    as_app_role()
    put(client_for(org.owner, org), PHOTO, picture())
    assert client_for(org.owner, other).get("/api/org/").json()["photo_url"] is None
    people = client_for(other_owner, other).get("/api/members/").json()
    assert all(m["photo_url"] is None for m in people)


def test_only_owners_and_admins_change_the_logo(org):
    tester = join(org, "tester@id.example")
    admin = join(org, "admin@id.example", Role.ADMIN)
    as_app_role()
    assert put(client_for(tester, org), LOGO, picture()).status_code == 403
    assert put(client_for(admin, org), LOGO, picture()).status_code == 200
    assert client_for(tester, org).delete(LOGO).status_code == 403


def test_uploads_are_limited(org, real_cache, monkeypatch):
    from apps.core.throttles import UploadThrottle

    monkeypatch.setattr(UploadThrottle, "THROTTLE_RATES", {"upload": "2/hour"})
    client = client_for(org.owner, org)
    codes = [put(client, LOGO, picture()).status_code for _ in range(3)]
    assert codes == [200, 200, 429]
    assert client.delete(LOGO).status_code == 204  # taking a picture down is never blocked


# --- Leaving -----------------------------------------------------------------------------------


def test_removing_someone_deletes_their_photo(org, django_capture_on_commit_callbacks):
    tester = join(org, "tester@id.example")
    as_app_role()
    put(client_for(tester, org), PHOTO, picture())
    (row,) = rows(org)
    with django_capture_on_commit_callbacks(execute=True):
        gone = client_for(org.owner, org).delete(f"/api/members/{tester.pk}/")
    assert gone.status_code == 204
    assert rows(org) == []
    assert not get_storage().exists(row.storage_key)


def test_deleting_an_account_deletes_its_photos(org, django_capture_on_commit_callbacks):
    tester = join(org, "tester@id.example")
    as_app_role()
    client = client_for(tester, org)
    put(client, PHOTO, picture())
    (row,) = rows(org)
    with django_capture_on_commit_callbacks(execute=True):
        assert client.post("/api/me/delete/").status_code == 204
    assert rows(org) == []
    assert not get_storage().exists(row.storage_key)


def test_purging_an_organisation_deletes_its_images(org):
    from datetime import timedelta

    from django.utils import timezone

    from apps.core.models import Organisation
    from apps.core.purge import purge_org_deleted

    as_app_role()
    client = client_for(org.owner, org)
    put(client, LOGO, picture())
    put(client, PHOTO, picture())
    kept = rows(org)
    assert len(kept) == 2
    with org_scope(org.pk):
        Organisation.all_objects.filter(pk=org.pk).update(
            deleted_at=timezone.now() - timedelta(days=31)
        )
        assert purge_org_deleted(org.pk)["files_identityimage"] == 2
    assert rows(org) == []
    assert not any(get_storage().exists(r.storage_key) for r in kept)


def test_a_storage_failure_does_not_undo_a_removal(
    org, django_capture_on_commit_callbacks, monkeypatch
):
    as_app_role()
    client = client_for(org.owner, org)
    put(client, LOGO, picture())

    def fail(self, key):
        raise OSError("storage is down")

    monkeypatch.setattr(type(get_storage()), "delete", fail)
    with django_capture_on_commit_callbacks(execute=True):
        assert client.delete(LOGO).status_code == 204
    assert rows(org) == []


def test_photo_links_are_made_for_the_people_asked_for(org):
    as_app_role()
    put(client_for(org.owner, org), PHOTO, picture())
    with org_scope(org.pk):
        links = identity.photo_urls([org.owner.pk])
        assert set(links) == {org.owner.pk}
        assert identity.photo_urls([]) == {}


# --- Hostile and very large pictures -----------------------------------------------------------


@pytest.mark.parametrize("fmt", ["PNG", "JPEG", "WEBP"])
def test_a_large_picture_is_shrunk_before_it_is_copied_and_still_turned_upright(fmt, monkeypatch):
    """Several full-size copies of a 40 megapixel picture could use up a small server's memory."""
    exif = Image.Exif()
    exif[0x0112] = 6
    image = Image.new("RGB", (3000, 3000), (255, 0, 0))
    image.paste((0, 0, 255), (0, 1500, 3000, 3000))
    out = io.BytesIO()
    image.save(out, fmt, exif=exif)

    sizes = []
    real = Image.Image.convert

    def convert(self, *args, **kwargs):
        sizes.append(self.size)
        return real(self, *args, **kwargs)

    monkeypatch.setattr(Image.Image, "convert", convert)
    kept_bytes = identity._redraw(io.BytesIO(out.getvalue()))
    assert max(max(size) for size in sizes) < 1200
    monkeypatch.undo()
    with Image.open(io.BytesIO(kept_bytes)) as kept:
        left, right = (kept.convert("RGB").getpixel((x, 128)) for x in (30, 226))
    assert left[2] > 200 and right[0] > 200


@pytest.mark.parametrize("error", [struct.error("bad"), zlib.error("bad"), IndexError("bad")])
def test_a_file_that_trips_the_decoder_is_refused_not_an_error(org, monkeypatch, error):
    def fail(*args, **kwargs):
        raise error

    monkeypatch.setattr("PIL.ImageFile.ImageFile.load", fail)
    as_app_role()
    response = put(client_for(org.owner, org), LOGO, picture())
    assert response.status_code == 400
    assert response.json()["code"] == "unreadable"


def test_another_site_cannot_change_a_picture(org):
    client = Client(headers={"X-Org": org.slug}, enforce_csrf_checks=True)
    client.force_login(org.owner)
    as_app_role()
    assert put(client, LOGO, picture()).status_code == 403
    assert client.delete(LOGO).status_code == 403
    assert rows(org) == []
