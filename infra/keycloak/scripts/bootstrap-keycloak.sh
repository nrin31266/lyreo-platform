#!/usr/bin/env bash
set -euo pipefail

DIR=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=_common.sh
source "$DIR/_common.sh"

"$DIR/wait-for-keycloak.sh"
login_admin

# Realm import already creates these objects. We verify/create roles idempotently so a partially
# initialized local realm can be repaired without clicking around the Keycloak UI.
for role in ADMIN LEARNER; do
  if ! kcadm get "roles/$role" -r "$REALM" >/dev/null 2>&1; then
    kcadm create roles -r "$REALM" -s "name=$role" >/dev/null
  fi
done

kcadm update "realms/$REALM" -s bruteForceProtected=true -s revokeRefreshToken=true \
  -s refreshTokenMaxReuse=0 >/dev/null
kcadm add-roles -r "$REALM" --rname "default-roles-$REALM" --rolename LEARNER >/dev/null

# Native registration supplies one display name. Keep the other installed profile rules.
PROFILE_UPDATE=$(
  kcadm get users/profile -r "$REALM" | python3 -c '
import json, sys
profile = json.load(sys.stdin)
for attribute in profile["attributes"]:
    if attribute["name"] == "lastName" and "required" in attribute:
        del attribute["required"]
        print(json.dumps(profile))
        break
'
)
if [[ -n "$PROFILE_UPDATE" ]]; then
  docker exec -i "$KEYCLOAK_CONTAINER" "$KCADM" update users/profile -r "$REALM" -f - \
    <<< "$PROFILE_UPDATE" >/dev/null
fi

# The realm JSON contains topology. The real local confidential secret comes from env and is
# synchronized with Core Service by scripts/init-dev-env.sh.
CORE_CLIENT_UUID=$(
  kcadm get clients -r "$REALM" -q clientId=lyreo-core-service --fields id --format csv --noquotes \
    | head -n1 || true
)
if [[ -z "$CORE_CLIENT_UUID" ]]; then
  echo "ERROR: lyreo-core-service client is missing from realm=$REALM" >&2
  exit 1
fi
kcadm update "clients/$CORE_CLIENT_UUID" -r "$REALM" -s directAccessGrantsEnabled=true >/dev/null
if [[ -n "${LYREO_CORE_CLIENT_SECRET:-}" ]]; then
  kcadm update "clients/$CORE_CLIENT_UUID" -r "$REALM" -s "secret=$LYREO_CORE_CLIENT_SECRET" >/dev/null
  kcadm add-roles -r "$REALM" --uusername service-account-lyreo-core-service \
    --cclientid realm-management --rolename manage-users >/dev/null
fi

# Retain the installed public Mobile client and callback for future browser-based flows.
# Realm import only runs on first initialization, so existing developer databases need reconciliation.
MOBILE_CLIENT_UUID=$(
  kcadm get clients -r "$REALM" -q clientId=lyreo-mobile --fields id --format csv --noquotes \
    | head -n1 || true
)
if [[ -z "$MOBILE_CLIENT_UUID" ]]; then
  echo "ERROR: lyreo-mobile client is missing from realm=$REALM" >&2
  exit 1
fi
kcadm update "clients/$MOBILE_CLIENT_UUID" -r "$REALM" \
  -s 'redirectUris=["lyreo://auth/callback"]' \
  -s 'attributes={"pkce.code.challenge.method":"S256","post.logout.redirect.uris":"lyreo://auth/callback"}' \
  >/dev/null

echo "Lyreo Keycloak topology verified: realm=$REALM roles=ADMIN,LEARNER mobileRedirect=lyreo://auth/callback"
