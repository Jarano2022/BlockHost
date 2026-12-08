#!/usr/bin/env bash
set -euo pipefail

if [ "${EULA:-false}" != "true" ]; then
  echo "Minecraft EULA has not been accepted. Accept it in the server setup before starting." >&2
  exit 1
fi

printf 'eula=true\n' > /data/eula.txt

if [ -f /data/server.jar ] && ! jar tf /data/server.jar >/dev/null 2>&1; then
  invalid_jar="/data/server.jar.invalid.$(date +%s)"
  echo "Found an invalid server JAR; preserving it as ${invalid_jar}."
  mv /data/server.jar "$invalid_jar"
fi

version="${VERSION:-1.21.4}"
if [ ! -s /data/server.jar ]; then
  manifest_url="https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"
  manifest="$(curl --fail --location --silent --show-error "$manifest_url")"

  if [ "$version" = "LATEST" ]; then
    version="$(printf '%s' "$manifest" | jq -r '.latest.release')"
  fi

  version_manifest_url="$(printf '%s' "$manifest" | jq -r --arg version "$version" '.versions[] | select(.id == $version) | .url' | head -n 1)"
  if [ -z "$version_manifest_url" ] || [ "$version_manifest_url" = "null" ]; then
    echo "Minecraft version ${version} was not found in Mojang's version manifest." >&2
    exit 1
  fi

  server_json="$(curl --fail --location --silent --show-error "$version_manifest_url")"
  server_jar_url="$(printf '%s' "$server_json" | jq -r '.downloads.server.url')"
  expected_sha1="$(printf '%s' "$server_json" | jq -r '.downloads.server.sha1')"
  echo "Downloading official Minecraft Java server ${version}..."
  curl --fail --location --silent --show-error "$server_jar_url" --output /data/server.jar

  actual_sha1="$(sha1sum /data/server.jar | cut -d ' ' -f 1)"
  if [ "$actual_sha1" != "$expected_sha1" ] || ! jar tf /data/server.jar >/dev/null 2>&1; then
    echo "Downloaded server JAR failed its integrity check." >&2
    exit 1
  fi
fi

if [ ! -f /data/server.properties ]; then
  printf 'server-port=%s\nonline-mode=true\n' "${SERVER_PORT:-25565}" > /data/server.properties
elif grep -q '^server-port=' /data/server.properties; then
  sed -i "s/^server-port=.*/server-port=${SERVER_PORT:-25565}/" /data/server.properties
else
  printf 'server-port=%s\n' "${SERVER_PORT:-25565}" >> /data/server.properties
fi

echo "Starting ${SERVER_NAME:-Minecraft} (${version}) on port ${SERVER_PORT:-25565}..."
exec java -Xms"${MEMORY:-1G}" -Xmx"${MEMORY:-1G}" -jar /data/server.jar nogui
