# Staff access: reaching the Admin Portal

Greenlit has two operator surfaces, both on the app's own domain (`https://greenlit.karmagroups.tech`):

| URL | What it is | Who can use it |
|---|---|---|
| `/staff` | The Admin Portal: organisations, AI spend, features, jobs, users, and the audit log. | Every staff role. |
| `/admin/` | Django's low-level model admin (served by the API through the Vercel proxy). | Superadmins in practice: the `ops`, `billing` and `readonly` groups have no model permissions there. |

Both are refused unless the account is staff **and** has two-step verification (TOTP) enrolled (`ENFORCE_STAFF_MFA`, on by default). A non-staff account sees a "not found" page at `/staff`, and staff routes under `/api/staff/` return 404 to it. Signed-in staff also get a **Staff portal** entry in their account menu; nobody else sees one.

## There is no staff sign-up

No page, link or invite code makes someone an operator. A person signs up as a normal user, and someone with shell access to the API promotes them with `grant_staff`. Every grant and revoke is written to the append-only staff audit log.

## Roles

| Role | Can |
|---|---|
| `superadmin` | Everything, including Django admin and changing other operators. |
| `ops` | Beta requests (accept, decline, re-invite), organisations (onboard, suspend, delete, restore), flags, jobs, users, AI controls. Cannot lock out or sign out another operator. |
| `billing` | Plan tier, storage limit, comped status, AI allowance and credit grants. |
| `readonly` | View the portal and the audit log. |

## Give someone access

1. They sign up at `https://greenlit.karmagroups.tech/sign-up` and verify their email.
2. Open **Render → `greenlit-api` → Shell** and run, as the owner role:

   ```bash
   DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py seed_staff_roles
   DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py grant_staff \
     --email person@example.com --role ops --reason "Joined the ops rota"
   ```

   `seed_staff_roles` is safe to run again; it only makes sure the groups exist. Use `--role superadmin` for the first operator (you).
3. They sign in at `/sign-in`. On their first visit to `/staff` they are sent to `/two-step/setup` to enrol TOTP and save recovery codes.
4. After that, `/staff` opens, and so does `/admin/` for a superadmin. Signing in with `?next=/admin/` returns them to the Django admin.

5. While `BETA_INVITE_ONLY` is on, nobody can create an organisation from the welcome page, operators included. The first superadmin sets up their own in **Organisations → New beta organisation**, with their own address as the owner.

Locally, run the same commands from `api/` with `DATABASE_URL` set to the owner role (see `CLAUDE.md`).

## Beta requests

Applications from the public `/beta` page wait in **Beta requests** in `/staff`, for `ops` and `superadmin` only. Accepting one creates the organisation and emails the applicant an owner invitation. Declining sends nothing and can be undone. If an invitation doesn't arrive or expires, open **Accepted** and send it again; the earlier link stops working. **Waiting for owner** means nobody has joined yet, not that the email was delivered. If the organisation was deleted, move the request back to waiting to accept it again; a second application from the same address is ignored.

The reason you give is kept permanently, so leave names and email addresses out of it. To meet a request to be forgotten, a superadmin deletes the application in Django admin (**Staff → Beta applications**). If the request was accepted and nobody joined, delete its organisation too: the invitation holds the address until the 30-day purge.

## Take access away

```bash
DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py grant_staff \
  --email person@example.com --role ops --revoke --reason "Left the company"
```

When their last role goes, the account stops being staff, and `/staff` and `/admin/` close to them at once. To also end their current sessions, a superadmin can use **Users → Manage → Sign out everywhere** in `/staff`.

## Check the deployment first

The Render service needs these set to the app's domain, or the `/admin/login/` redirect and form posts in Django admin fail:

- `FRONTEND_URL=https://greenlit.karmagroups.tech`
- `CSRF_TRUSTED_ORIGINS=https://greenlit.karmagroups.tech`
- `DJANGO_ALLOWED_HOSTS` includes `greenlit.karmagroups.tech`

`web/vercel.json` already proxies `/admin/`, `/static/`, `/api/` and `/_allauth/` to the API, so both surfaces stay on one domain and one session cookie.
