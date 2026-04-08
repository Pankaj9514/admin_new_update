#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SQL_FILE="${SCRIPT_DIR}/seed_test_admin.sql"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required."
  echo "Example:"
  echo "  export DATABASE_URL='postgresql://postgres:postgres@localhost:5432/postgrace'"
  exit 1
fi

psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -f "${SQL_FILE}"

echo
echo "Seed complete."
echo "Tester login:"
echo "  Email:    madhavkumar691996@gmail.com"
echo "  Password: Admin@12345"
