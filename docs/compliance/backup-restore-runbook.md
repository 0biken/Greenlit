# Backup & Restore Runbook (`M9-06`)

> Target RTO: **<= 8 hours** · Target RPO: **<= 24 hours** · Frequency: **Monthly drill** logged via `/staff` (`POST /api/staff/ops/backup-drill/`).

## 1. Automated Backup Schedule

- **PostgreSQL:** Nightly compressed custom-format dump (`pg_dump -Fc`) via `docker/production/backup.sh`, retained locally for **30 days** and synced off-box (`BACKUP_RCLONE_TARGET`).
- **Object Storage:** S3 / Cloudflare R2 bucket versioning enabled (`E2EE`/provider encryption at rest).

## 2. Monthly Timed Restore Drill

Run against a **separate staging/scratch database** (never overwrite live production):

1. Start timer and verify target restore database is isolated (no production workers or external email webhooks pointing at it).
2. Fetch the latest off-box dump (`greenlit-<timestamp>.dump`).
3. Provision empty DB + roles (`docker/postgres-init.sql` for `greenlit_owner` and `greenlit_app`).
4. Restore:
   ```bash
   pg_restore -U greenlit_owner -d greenlit_restore --clean --if-exists greenlit-<timestamp>.dump
   ```
5. Verify schema & integrity:
   - Run `DATABASE_URL=...greenlit_owner... python manage.py migrate --check` -> 0 unapplied migrations.
   - Verify non-zero row counts in `core_orgregistry`, `core_auditevent`, and `core_staffauditevent`.
   - Confirm `greenlit_app` enforces RLS (`pytest ../tests/isolation/test_cross_tenant.py` against a disposable test DB on staging, or read-only `app.org_id` unset failure check).
6. Stop timer; confirm total elapsed time is well below **8 hours**.
7. Record proof in the Staff Portal:
   - Open `/staff` -> **Backup restore verification** -> **Log restore test**, entering restore timestamp, elapsed duration, and backup artifact ID (stored in append-only `StaffAuditEvent` under action `staff.ops.backup_restore_verified`).
   - Tear down the temporary restore database.
