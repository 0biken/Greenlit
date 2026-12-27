# Greenlit Authorised Sub-Processors (`M9-10`)

> Matches `Greenlit Security and Tenancy Design.md` (§10) and `docs/deploy.md`. Update the **Selected Provider & Region** column once `D-007` and `D-008` hosting/AI vendor contracts are finalised for Beta.

| Service Category | Data Processed | Security & Contractual Requirements | Status / Configuration |
| --- | --- | --- | --- |
| **API hosting (Railway)** | All API traffic, in transit | TLS in transit; region per `D-007` | Railway: the web app sends API traffic there (`web/vercel.json`) |
| **Web hosting (Vercel)** | Page requests, and API traffic passed on to Railway | TLS in transit | Vercel (`web/vercel.json`) |
| **PostgreSQL, Redis & worker hosting** | All tenant records, account records, audit logs | Encryption at rest, TLS in transit, single chosen region (`D-007`), published SOC 2 / ISO security report | `[Vendor & Region per D-007]` |
| **Object Storage (S3 / Cloudflare R2)** | Uploaded PRDs, screenshots, videos, QA reports, evidence attachments | Private buckets only, versioning enabled, 15-minute presigned GET/PUT URLs, served as attachments (`nosniff`) | `[Vendor & Region per D-007]` |
| **AI Model Provider** | Delimited document passages, screenshots, or aggregate release facts submitted for drafting | Business terms **excluding training on customer data**, short/zero data retention (`D-008`) | Google Gemini API. `[confirm the paid API and its non-training terms, D-008]`. Until then the public privacy policy makes no promise about Google's use |
| **Transactional Email (Brevo)** | User names, email addresses, digest item titles & links (**never** document/defect/evidence text) | Domain authenticated (SPF, DKIM, DMARC); open and click tracking disabled (`decision 009`); signed webhook secret | Brevo (`django-anymail[brevo]`) |
| **Error Monitoring (Sentry)** | Technical stack traces and request/job IDs | `config/observability.py` scrubs PII, auth headers, and document text before transmission | Sentry (gated on `SENTRY_DSN`) |
| **Malware Scanning (ClamAV)** | Uploaded file streams during scan | Ephemeral stream scan; infected files rejected and deleted from storage immediately | Self-hosted ClamAV sidecar container (`CLAMAV_HOST`) |
| **Breached-Password Check (HIBP Range API)** | First **5 hex characters** of SHA-1 password hash only | k-anonymity prefix query; fails open on timeout; no email, username, or full hash leaves Greenlit | Have I Been Pwned Pwned Passwords range API |
