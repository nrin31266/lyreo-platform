#!/bin/sh
set -eu
MVNW_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PROPS="$MVNW_DIR/.mvn/wrapper/maven-wrapper.properties"
URL=$(sed -n 's/^distributionUrl=//p' "$PROPS")
VERSION=3.9.14
FALLBACK_URL="https://archive.apache.org/dist/maven/maven-3/$VERSION/binaries/apache-maven-$VERSION-bin.zip"
CACHE="${MAVEN_USER_HOME:-$HOME/.m2}/wrapper/dists/apache-maven-$VERSION"
MAVEN_HOME="$CACHE/apache-maven-$VERSION"

download_zip() {
  target_url="$1"
  out_file="$2"
  attempt=1
  while [ "$attempt" -le 3 ]; do
    rm -f "$out_file"
    if command -v curl >/dev/null 2>&1; then
      if curl -fsSL "$target_url" -o "$out_file"; then
        return 0
      fi
    elif wget -q "$target_url" -O "$out_file"; then
      return 0
    fi
    if [ "$attempt" -lt 3 ]; then
      sleep $((attempt * 3))
    fi
    attempt=$((attempt + 1))
  done
  rm -f "$out_file"
  return 1
}

if [ ! -x "$MAVEN_HOME/bin/mvn" ]; then
  mkdir -p "$CACHE"
  ZIP="$CACHE/apache-maven-$VERSION-bin.zip"
  echo "Downloading Maven $VERSION..." >&2
  if ! download_zip "$URL" "$ZIP.part"; then
    echo "Primary Maven mirror failed; trying Apache archive..." >&2
    download_zip "$FALLBACK_URL" "$ZIP.part"
  fi
  mv "$ZIP.part" "$ZIP"
  (cd "$CACHE" && unzip -q -o "$ZIP")
fi
exec "$MAVEN_HOME/bin/mvn" "$@"
