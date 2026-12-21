#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
umask 077

# Copy templates only when the developer has not created a local file yet.
copy_if_missing() {
  local src=$1
  local dst=${1%.example}
  if [[ ! -f "$dst" ]]; then
    cp "$src" "$dst"
    echo "created ${dst#$ROOT/}"
  fi
}

# Local configuration lives with each executable.
for example in \
  "$ROOT/infra/docker/.env.example" \
  "$ROOT/infra/keycloak/.env.example" \
  "$ROOT/apps/core-service/.env.example" \
  "$ROOT/apps/ai-service/.env.example" \
  "$ROOT/apps/admin-web/.env.example" \
  "$ROOT/apps/learner-web/.env.example" \
  "$ROOT/apps/mobile/.env.example" \
  "$ROOT/tools/data-import/.env.example"; do
  copy_if_missing "$example"
done

DOCKER_ENV="$ROOT/infra/docker/.env"
KC_ENV="$ROOT/infra/keycloak/.env"
CORE_ENV="$ROOT/apps/core-service/.env"
AI_ENV="$ROOT/apps/ai-service/.env"
DATA_ENV="$ROOT/tools/data-import/.env"

get_env() {
  local file=$1 key=$2
  sed -n "s/^${key}=//p" "$file" | tail -n1
}

# Use Python instead of sed replacement so base64/slashes/equals signs are never interpreted.
set_env() {
  local file=$1 key=$2 value=$3
  if grep -q "^${key}=" "$file"; then
    python3 - "$file" "$key" "$value" <<'PY'
from pathlib import Path
import sys
path, key, value = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
lines = path.read_text().splitlines()
out = [f"{key}={value}" if line.startswith(key + '=') else line for line in lines]
path.write_text('\n'.join(out) + '\n')
PY
  else
    printf '\n%s=%s\n' "$key" "$value" >> "$file"
  fi
}

# Backfill only a missing/empty pronunciation namespace; preserve developer-owned prefixes.
AUDIO_NAMESPACE=$(get_env "$CORE_ENV" LYREO_LEXICON_AUDIO_NAMESPACE)
if [[ -z "${AUDIO_NAMESPACE//[\"\'[:space:]]/}" ]]; then
  set_env "$CORE_ENV" LYREO_LEXICON_AUDIO_NAMESPACE lexicon-audio/runtime-v1
fi

# Keep the local confidential client secret in sync with Keycloak and Core.
CORE_SECRET=$(get_env "$DOCKER_ENV" LYREO_CORE_CLIENT_SECRET)
if [[ -z "$CORE_SECRET" || "$CORE_SECRET" == "lyreo-local-core-secret-change-me" ]]; then
  CORE_SECRET=$(openssl rand -hex 32)
  set_env "$DOCKER_ENV" LYREO_CORE_CLIENT_SECRET "$CORE_SECRET"
fi
set_env "$KC_ENV" LYREO_CORE_CLIENT_SECRET "$CORE_SECRET"
set_env "$CORE_ENV" KEYCLOAK_ADMIN_CLIENT_SECRET "$CORE_SECRET"

# Keep Keycloak admin credentials aligned between the container and bootstrap scripts.
KC_ADMIN=$(get_env "$DOCKER_ENV" KEYCLOAK_ADMIN)
KC_PASSWORD=$(get_env "$DOCKER_ENV" KEYCLOAK_ADMIN_PASSWORD)
set_env "$KC_ENV" KEYCLOAK_ADMIN "${KC_ADMIN:-admin}"
set_env "$KC_ENV" KEYCLOAK_ADMIN_PASSWORD "${KC_PASSWORD:-admin-local-change-me}"

# Upgrade only the previous public dev default. Keep any custom seed passwords.
for key in KEYCLOAK_SEED_ADMIN_PASSWORD KEYCLOAK_SEED_LEARNER_PASSWORD; do
  if [[ "$(get_env "$KC_ENV" "$key")" == 'Password123!ChangeMe' ]]; then
    set_env "$KC_ENV" "$key" "$(get_env "$KC_ENV.example" "$key")"
  fi
done

# Resolve local PostgreSQL connection settings from the compose environment so custom host ports work.
DB_NAME=$(get_env "$DOCKER_ENV" POSTGRES_DB)
DB_USER=$(get_env "$DOCKER_ENV" POSTGRES_USER)
DB_PASSWORD=$(get_env "$DOCKER_ENV" POSTGRES_PASSWORD)
DB_PORT=$(get_env "$DOCKER_ENV" POSTGRES_PORT)
DB_NAME=${DB_NAME:-lyreo_dev}
DB_USER=${DB_USER:-lyreo}
DB_PASSWORD=${DB_PASSWORD:-lyreo_dev_password}
DB_PORT=${DB_PORT:-5432}
set_env "$CORE_ENV" DATABASE_URL "jdbc:postgresql://localhost:${DB_PORT}/${DB_NAME}"
set_env "$CORE_ENV" DATABASE_USERNAME "$DB_USER"
set_env "$CORE_ENV" DATABASE_PASSWORD "$DB_PASSWORD"
set_env "$DATA_ENV" DATABASE_URL "postgresql://${DB_USER}:${DB_PASSWORD}@localhost:${DB_PORT}/${DB_NAME}"

# Backfill clean-release and R2 region defaults without overwriting local selections.
for key in \
  GRAMMAR_TOEIC_RELEASE_VERSION \
  GRAMMAR_TOEIC_RELEASE_SCHEMA_VERSION \
  GRAMMAR_TOEIC_RELEASE_DIR \
  GRAMMAR_TOEIC_RELEASE_URL \
  GRAMMAR_TOEIC_RELEASE_SHA256 \
  GRAMMAR_TOEIC_RAW_DIR \
  LEXICON_RELEASE_VERSION \
  LEXICON_RELEASE_SCHEMA_VERSION \
  LEXICON_RELEASE_DIR \
  LEXICON_RELEASE_URL \
  LEXICON_RELEASE_SHA256 \
  VOCABULARY_RELEASE_URL \
  R2_REGION LOCAL_STORAGE_ROOT DATA_DRIVE_REMOTE; do
  if ! grep -q "^${key}=" "$DATA_ENV"; then
    set_env "$DATA_ENV" "$key" "$(get_env "$DATA_ENV.example" "$key")"
  fi
done

# Older importer env files used R2 implicitly. Preserve that configured target on upgrade.
if ! grep -q '^STORAGE_MODE=' "$DATA_ENV"; then
  if [[ -n "$(get_env "$DATA_ENV" R2_ENDPOINT)" && -n "$(get_env "$DATA_ENV" R2_ACCESS_KEY_ID)" && -n "$(get_env "$DATA_ENV" R2_SECRET_ACCESS_KEY)" ]]; then
    set_env "$DATA_ENV" STORAGE_MODE r2
  else
    set_env "$DATA_ENV" STORAGE_MODE local
  fi
fi

# AES-GCM provider credentials need a local 256-bit master key. Never copy it into frontend env.
if [[ -z "$(get_env "$CORE_ENV" MASTER_ENCRYPTION_KEY)" ]]; then
  set_env "$CORE_ENV" MASTER_ENCRYPTION_KEY "$(openssl rand -base64 32 | tr -d '\n')"
  echo 'generated MASTER_ENCRYPTION_KEY'
fi

# Protect the private Core -> FastAPI capability boundary with one shared local token.
AI_TOKEN=$(get_env "$CORE_ENV" AI_SERVICE_INTERNAL_TOKEN)
if [[ -z "$AI_TOKEN" || "$AI_TOKEN" == "change-me" ]]; then
  AI_TOKEN=$(openssl rand -hex 32)
fi
set_env "$CORE_ENV" AI_SERVICE_INTERNAL_TOKEN "$AI_TOKEN"
set_env "$AI_ENV" AI_SERVICE_INTERNAL_TOKEN "$AI_TOKEN"

# Dev-only bootstrap endpoints use a separate token so the AI service credential is not reused.
BOOTSTRAP_TOKEN=$(get_env "$CORE_ENV" DEV_BOOTSTRAP_TOKEN)
if [[ -z "$BOOTSTRAP_TOKEN" || "$BOOTSTRAP_TOKEN" == "lyreo-dev-bootstrap-token-change-me" ]]; then
  BOOTSTRAP_TOKEN=$(openssl rand -hex 24)
fi
set_env "$CORE_ENV" DEV_BOOTSTRAP_TOKEN "$BOOTSTRAP_TOKEN"
set_env "$KC_ENV" DEV_BOOTSTRAP_TOKEN "$BOOTSTRAP_TOKEN"

echo 'Local environment files synchronized.'
echo 'For R2 storage, add the team credentials to apps/core-service/.env and tools/data-import/.env.'

if [[ -f "$DATA_ENV" ]]; then
  DATA_URL=$(get_env "$DATA_ENV" GRAMMAR_TOEIC_RELEASE_URL)
  if [[ -n "$DATA_URL" ]]; then
    echo 'Grammar/TOEIC clean release URL configured; run make setup-data when you want to install content.'
  else
    echo 'Grammar/TOEIC clean release URL is not configured; add the uploaded archive URL before make data-fetch.'
  fi
fi
