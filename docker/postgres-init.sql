-- Run once as the postgres superuser, connected to the greenlit database (docker compose and CI do).

-- Runs migrations and tests, and owns the tables. It must not be a superuser: superusers skip
-- row-level security even when it is forced, so tests would pass on code that fails in production.
CREATE ROLE greenlit_owner LOGIN PASSWORD 'greenlit_owner' NOSUPERUSER NOBYPASSRLS CREATEDB NOCREATEROLE;
ALTER DATABASE greenlit OWNER TO greenlit_owner;

-- The running app connects as this role. It must not own tables or bypass row-level security (SEC §5).
CREATE ROLE greenlit_app LOGIN PASSWORD 'greenlit_app' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE greenlit TO greenlit_app;
GRANT USAGE ON SCHEMA public TO greenlit_app;
-- No default privileges: each migration grants the app role exactly what it needs on its own
-- tables (append-only tables get SELECT, INSERT only). Defaults would hand it everything.
-- Lets the test suite switch to the app role (SET ROLE) to prove isolation.
GRANT greenlit_app TO greenlit_owner;
