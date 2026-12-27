# Greenlit Data Processing Addendum (Draft for Beta · Counsel Review Pending)

> **Status:** Operational template prepared for Stage E Private Beta (`M9-10`). Have qualified privacy counsel review and confirm jurisdiction-specific clauses (NDPA 2023 and UK/EU GDPR) before execution with design partners.

**Parties:**
- **Customer ("Controller"):** `[Customer Legal Name]`, `[Customer Address]`
- **Processor ("Greenlit"):** `[Greenlit Legal Entity / Founder: Obioma Ezeocha]`
- **Effective Date:** `[Date]`

## 1. Roles and Scope

Customer acts as Data Controller (or authorised processor on behalf of its client controllers) for product specifications, test cases, test run results, defect records, screenshots, screen recordings, and user account identifiers uploaded to the Greenlit workspace (`"Customer Data"`). Greenlit acts as Data Processor with respect to Customer Data and as Data Controller only for account credentials, security audit telemetry, and aggregated usage/AI metering logs needed to operate and secure the service.

## 2. Customer Instructions & Zero-Content Operator Access

- Greenlit processes Customer Data solely on Customer's documented instructions via the web application and API.
- Greenlit operations staff manage workspace provisioning, quota overrides, feature flags, and failed background jobs through metadata-only administrative controls and do not view uploaded PRDs, screenshots, videos, defect descriptions, or evidence downloads during normal operations.
- Greenlit never trains foundation or custom AI models on Customer Data and connects to the AI provider only under business terms that exclude model training and enforce short/zero prompt retention.

## 3. Security Measures

Greenlit maintains technical and organisational controls matching `Greenlit Security and Tenancy Design.md`, including:

- **Tenant isolation:** Forced PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`) on every tenant table; application runtime operates under a restricted non-superuser role (`greenlit_app`).
- **Encryption:** TLS 1.2+ in transit (HSTS enabled); provider-managed encryption at rest for database backups and object storage; Fernet field-level encryption for TOTP authenticator secrets.
- **Access & authentication:** Argon2id password hashing, breached-password k-anonymity check, mandatory TOTP two-step verification for organisation owners, admins, and Greenlit staff.
- **File safety:** Content-verified allow-lists (HTML and SVG refused), malware scanning (`ClamAV`) prior to availability, and 15-minute signed download URLs served as sandboxed attachments.
- **Auditability:** Immutable, append-only `AuditEvent` and `StaffAuditEvent` ledgers enforced by database triggers.

## 4. Sub-Processors

Authorised sub-processors and their processing scope are listed in [subprocessors.md](subprocessors.md). Greenlit will provide at least `[15 / 30]` days' advance notice before adding or replacing a sub-processor handling Customer Data.

## 5. Cross-Border Data Transfers

- Primary hosting region: `[Insert chosen region from D-007, e.g., eu-west / eu-central]` selected for Lagos and London latency and documented transfer safeguards.
- Transfers subject to the Nigeria Data Protection Act (NDPA 2023) and GDPR / UK GDPR rely on `[Standard Contractual Clauses / NDPC adequacy or transfer instrument confirmed by counsel]`.

## 6. Data Subject Rights, Export, and Retention

- Organisation owners and admins can export complete workspace data (JSON records, uploaded files and audit log, via `/settings`) and delete their organisation at any time.
- Users can export and delete their individual account data from `/settings/profile`.
- Deleted projects and defects can be restored for **30 days**, then a nightly purge erases them. A project is erased with everything in it, signed reports included.
- Soft-deleted organisations remain recoverable for **30 days** before automated hard purge removes tenant records and object storage blobs (with encrypted database backups aging out over their 30-day rotation window).

## 7. Personal Data Breach Notification

In the event of a confirmed breach affecting Customer Data, Greenlit follows [incident-response.md](incident-response.md) and notifies Customer without undue delay (targeting well within the **72-hour** statutory notification window under NDPA 2023 and GDPR to support Customer's regulatory obligations).

**Signed for Customer:** `________________________` · Date: `________`  
**Signed for Greenlit:** `________________________` · Date: `________`
