# Files

Uploads and downloads (TASKS M1-14, ARCH §5, SEC §6 and §8, PRD §9 "File types"). Code: `api/apps/files/`. Tests: `api/apps/files/tests/test_files.py`, plus the permission table and the isolation suite, which cover these routes automatically.

Only `apps.files` touches storage. Other modules store a file's ID and never a path.

## Flow

1. `POST /api/projects/{key}/files/` with `{kind, name, size}`. Needs the "write cases, record runs, attach evidence" right and a project you can see. Checks the kind, that the name is a type this kind accepts, the size limit and the organisation's quota. Returns the file record and an upload target valid for 15 minutes.
2. The browser sends the bytes to the target. The target is `PUT` with the raw bytes and the given `Content-Type`. For object storage the signature fixes the type and the exact size, so the bucket refuses anything else. (Cloudflare R2 has no presigned `POST`, so it is not used; the front end still understands one.)
3. `POST /api/files/{id}/complete/` queues the `scan_file` job. It is safe to call twice.
4. The job checks the real size, identifies the content by its bytes, hashes it (SHA-256) and scans it for malware. Only then is the state `available`. A file whose content is not on the kind's list becomes `rejected`, and an infected file becomes `infected`; in both cases the stored bytes are deleted.
5. `GET /api/files/{id}/` to poll; `GET /api/files/{id}/download/` returns a link valid for 15 minutes. Before the file is available it answers 409.

Keys are `{org_id}/{project_id}/{uuid}`. Downloads are always attachments with `nosniff`, and never rendered inside the app. Logos and photos are the one exception, below.

## What each kind accepts

| Kind | Types | Limit |
| --- | --- | --- |
| `prd` | PDF, DOCX, Markdown, plain text | 20 MB |
| `screenshot` | PNG, JPEG, WebP | 20 MB |
| `qa_report` | PDF, DOCX | 20 MB |
| `evidence` | PNG, JPEG, WebP, GIF, MP4, WebM, MOV, PDF, plain text, JSON | 200 MB |

HTML and SVG are refused whatever they are called. A renamed file is judged by its content. The refusal message names the accepted types (UX §9), for example "This file type isn't supported here. Use PDF or DOCX."

The organisation quota is 10 GB on the starter plan (`ORG_STORAGE_QUOTA_BYTES`), counting pending, scanning and available files.

## Logos and photos

An organisation can have a logo, and each member a photo. They are the only uploads shown inside the app, so they follow stricter rules (`identity.py`, tests in `test_identity.py`):

- **The original is never stored.** It is checked by its bytes (PNG, JPEG or WebP, up to 5 MB), scanned for malware, refused above 40 megapixels before it is decoded, then redrawn as a new 256 x 256 WebP. Names, location and colour profiles do not survive.
- **`PUT` and `DELETE` on `/api/org/logo/`** (owners and admins) and **`/api/org/my-photo/`** (any member, their own only). The picture is sent to the API as a form, not straight to the bucket, and the answer waits for the scan. If the scanner cannot be reached the answer is 503 and nothing is kept.
- **Pictures belong to one organisation.** Someone in two organisations adds a photo to each. Keys are `{org_id}/identity/{uuid}.webp`, and links last 15 minutes like any other.
- **They are deleted at once**, with their file, when replaced or removed, when the person is removed or deletes their account, and when the organisation is erased. If storage refuses the delete, it is logged by key and the file stays behind with nothing pointing at it.
- They are in the organisation's export, under `images/`, and do not count towards its storage quota.

## Settings

| Variable | Development | Staging and production |
| --- | --- | --- |
| `FILE_STORAGE_BACKEND` | `local` (files in `api/var/files`) | `s3`; `manage.py check` refuses anything else (greenlit.E003) |
| `FILE_STORAGE_BUCKET`, `FILE_STORAGE_ENDPOINT`, `FILE_STORAGE_REGION`, `FILE_STORAGE_ACCESS_KEY`, `FILE_STORAGE_SECRET_KEY` | unused | the private bucket; links are signed with SigV4 |
| `MALWARE_SCANNER` | `stub` | `clamav`; `manage.py check` warns about the stub (greenlit.W002), which finds no real malware |
| `CLAMAV_HOST`, `CLAMAV_PORT` | unused | the ClamAV daemon |

The ClamAV image is built from `docker/production/Dockerfile.clamav`, which raises its 100 MB limits to fit 200 MB evidence. If ClamAV cannot be reached, the scan job retries and then waits in the dead-job list for an admin; the file is never released unscanned.

## What the bucket and the page need

The browser talks to object storage directly, so two things must allow it. Without either one, every upload fails with "Failed to fetch".

1. **The page's Content-Security-Policy** must name the storage address in `connect-src`, `img-src` and `media-src`. On the VPS, set `FILE_STORAGE_ORIGIN`. On Vercel it is written in `web/vercel.json`, which allows any Cloudflare R2 account address; replace `https://*.r2.cloudflarestorage.com` with your own bucket's address to be stricter, or with your S3 address if you use AWS. `web/e2e/csp.spec.ts` checks an upload under this policy.
2. **The bucket's CORS rules** must let the app's address send `PUT` with a `Content-Type`. In the R2 dashboard (bucket, Settings, CORS policy):

```json
[
  {
    "AllowedOrigins": ["https://app.your-domain.com"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

## Testing malware handling

The stub scanner flags the standard EICAR test file and Greenlit's own `TEST_MARKER` (`apps/files/scanner.py`). Desktop antivirus, including Windows Defender, quarantines EICAR as soon as it is written to disk. That is why the tests write the marker and check EICAR only in memory.

## Not yet proven

Logos and photos up to 5 MB pass through whatever sits in front of the API. Check one of nearly 5 MB on the deployed site: a proxy with a smaller limit would refuse it first.

The S3 and ClamAV paths are tested only as far as can be done without the services: S3 links are signed and inspected locally, and an unreachable scanner is shown to hold files back. Neither has run against MinIO or ClamAV, which need Docker or a staging environment.
