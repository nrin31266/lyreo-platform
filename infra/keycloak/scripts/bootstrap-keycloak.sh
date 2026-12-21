#!/usr/bin/env bash
set +x
set -euo pipefail

DIR=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=_common.sh
source "$DIR/_common.sh"

if [[ $# -gt 1 || ( $# -eq 1 && "$1" != --learner-web-only && "$1" != --google-only ) ]]; then
  echo "Usage: $0 [--learner-web-only|--google-only]" >&2
  exit 2
fi

google_enabled=false
if [[ ${1:-} != --learner-web-only && ( -n ${KEYCLOAK_GOOGLE_CLIENT_ID:-} || -n ${KEYCLOAK_GOOGLE_CLIENT_SECRET:-} ) ]]; then
  if [[ ! ${KEYCLOAK_GOOGLE_CLIENT_ID:-} =~ ^[^[:space:]]+$ || ! ${KEYCLOAK_GOOGLE_CLIENT_SECRET:-} =~ ^[^[:space:]]+$ ]]; then
    echo "ERROR: configure both Google client ID and secret without whitespace, or leave both empty." >&2
    exit 2
  fi
  google_enabled=true
elif [[ ${1:-} == --google-only ]]; then
  echo "Google identity provider unchanged (no client configured)."
  exit 0
fi

"$DIR/wait-for-keycloak.sh"
login_admin

# Reconcile only this dedicated local client. Reuse the import payload so existing
# volumes get the same redirect restrictions and access-token mapper as fresh ones.
sync_learner_web() {
  local client uuid
  client=$(python3 -c '
import json, sys
clients = json.load(open(sys.argv[1]))["clients"]
print(json.dumps(next(c for c in clients if c["clientId"] == "lyreo-learner-web")))
' "$DIR/../import/lyreo-realm.json")
  uuid=$(kcadm get clients -r "$REALM" -q clientId=lyreo-learner-web --fields id --format csv --noquotes)
  if [[ -n "$uuid" ]]; then
    docker exec -i "$KEYCLOAK_CONTAINER" "$KCADM" update "clients/$uuid" -r "$REALM" -f - <<< "$client" >/dev/null
  else
    docker exec -i "$KEYCLOAK_CONTAINER" "$KCADM" create clients -r "$REALM" -f - <<< "$client" >/dev/null
  fi
  echo "Learner Web client synchronized: realm=$REALM"
}

if [[ ${1:-} == --learner-web-only ]]; then
  sync_learner_web
  exit
fi

sync_google() {
  if [[ "$google_enabled" != true ]]; then return; fi
  local provider action=create target=identity-provider/instances
  provider=$(kcadm get "$target" -r "$REALM" --fields alias,providerId | python3 -c '
import json, sys
print(next((p["providerId"] for p in json.load(sys.stdin) if p["alias"] == "google"), ""))
')
  if [[ -n "$provider" ]]; then
    if [[ "$provider" != google ]]; then
      echo "ERROR: another identity provider owns the google alias." >&2
      exit 1
    fi
    action=update
    target+=/google
  fi

  # Pass credentials only through stdin. Suppress CLI response bodies on errors.
  if ! python3 -c '
import json, os
print(json.dumps({
    "alias": "google", "providerId": "google", "enabled": True,
    "trustEmail": False, "storeToken": False, "addReadTokenRoleOnCreate": False,
    "firstBrokerLoginFlowAlias": "first broker login",
    "config": {
        "clientId": os.environ["KEYCLOAK_GOOGLE_CLIENT_ID"],
        "clientSecret": os.environ["KEYCLOAK_GOOGLE_CLIENT_SECRET"],
        "defaultScope": "openid profile email",
        "useJwksUrl": "true"
    }
}))
' | docker exec -i "$KEYCLOAK_CONTAINER" "$KCADM" "$action" "$target" -r "$REALM" -f - >/dev/null 2>&1; then
    echo "ERROR: failed to $action Google identity provider in realm=$REALM." >&2
    exit 1
  fi
  echo "Google identity provider synchronized: realm=$REALM"
}

if [[ ${1:-} == --google-only ]]; then
  sync_google
  exit
fi

# Realm import already creates these objects. We verify/create roles idempotently so a partially
# initialized local realm can be repaired without clicking around the Keycloak UI.
for role in ADMIN LEARNER; do
  if ! kcadm get "roles/$role" -r "$REALM" >/dev/null 2>&1; then
    kcadm create roles -r "$REALM" -s "name=$role" >/dev/null
  fi
done

kcadm update "realms/$REALM" -s bruteForceProtected=true -s revokeRefreshToken=true \
  -s refreshTokenMaxReuse=0 -s registrationAllowed=true -s registrationEmailAsUsername=true \
  -s loginWithEmailAllowed=true -s duplicateEmailsAllowed=false -s loginTheme=lyreo >/dev/null
kcadm add-roles -r "$REALM" --rname "default-roles-$REALM" --rolename LEARNER >/dev/null

# Keep the public registration profile intentionally small. Keycloak still owns
# password confirmation and validation, while learners only provide email and a display name.
PROFILE_UPDATE=$(kcadm get users/profile -r "$REALM" | python3 -c '
import json, sys
profile = json.load(sys.stdin)
for attribute in profile.get("attributes", []):
    name = attribute.get("name")
    if name in {"username", "lastName"}:
        attribute["permissions"] = {"view": ["admin"], "edit": ["admin"]}
    elif name == "firstName":
        attribute["displayName"] = "Display name"
        attribute["required"] = {"roles": ["user"]}
    elif name == "email":
        attribute["required"] = {"roles": ["user"]}
print(json.dumps(profile))
')
docker exec -i "$KEYCLOAK_CONTAINER" "$KCADM" update users/profile -r "$REALM" -f - <<< "$PROFILE_UPDATE" >/dev/null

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

sync_learner_web
sync_google

echo "Lyreo Keycloak topology verified: realm=$REALM roles=ADMIN,LEARNER mobileRedirect=lyreo://auth/callback"
