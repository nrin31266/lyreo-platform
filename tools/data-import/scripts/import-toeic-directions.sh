#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
IMPORT_DIR="$ROOT/tools/data-import"

if [[ ! -f "$IMPORT_DIR/.env" ]]; then
  echo "Missing tools/data-import/.env. Run 'make init-env' first." >&2
  exit 1
fi

resolve_caller_path() {
  local raw="$1"
  [[ "$raw" == /* ]] && printf '%s\n' "$raw" || printf '%s/%s\n' "$PWD" "$raw"
}

args=()
while (($#)); do
  case "$1" in
    --source-dir|--part1-sample-image|--preview-dir)
      if (($# >= 2)); then
        args+=("$1" "$(resolve_caller_path "$2")")
        shift 2
      else
        args+=("$1")
        shift
      fi
      ;;
    --source-dir=*|--part1-sample-image=*|--preview-dir=*)
      flag="${1%%=*}"
      val="${1#*=}"
      args+=("$flag=$(resolve_caller_path "$val")")
      shift
      ;;
    *)
      args+=("$1")
      shift
      ;;
  esac
done

cd "$IMPORT_DIR"
set -a
# shellcheck disable=SC1091
source ./.env
set +a

exec uv run --locked --extra dev python import_toeic_directions.py "${args[@]}"
