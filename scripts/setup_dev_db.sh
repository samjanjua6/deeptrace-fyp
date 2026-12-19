#!/usr/bin/env bash
# Create the DeepTrace schema in a fresh Postgres and load demo data.
# Needs DATABASE_URL (see .env.example) and a running Postgres (docker compose up -d).
set -euo pipefail
cd "$(dirname "$0")/.."

prisma generate --schema prisma/schema.prisma
prisma db push --schema prisma/schema.prisma --skip-generate
# Extensions, row-level security policies, immutability triggers, case-number sequence
psql "${DATABASE_URL%%\?*}" -v ON_ERROR_STOP=1 -q -f app/db/migrations/001_extensions.sql
python scripts/seed_dev.py
