# Sourced by backup.sh and check-beat.sh. Prints the database's superuser.
#
# Both scripts read every organisation's rows, which row-level security refuses to anyone else.
# It is `postgres`, or `greenlit_owner` on a volume made before the roles were separated.
db_superuser() {
  local role
  for role in postgres greenlit_owner; do
    if [ "$("$@" psql -U "$role" -d greenlit -tAc \
      "SELECT rolsuper FROM pg_roles WHERE rolname = current_user" 2>/dev/null </dev/null)" = "t" ]; then
      echo "$role"
      return 0
    fi
  done
  echo "No database superuser found: is the db service running?" >&2
  return 1
}
