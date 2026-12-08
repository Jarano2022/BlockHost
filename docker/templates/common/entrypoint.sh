#!/usr/bin/env bash
set -euo pipefail

if [ "${EULA:-false}" != "true" ]; then
  echo "Minecraft EULA has not been accepted." >&2
  exit 1
fi

version="${VERSION:?Minecraft VERSION is required}"
loader_version="${LOADER_VERSION:-}"
server_type="${SERVER_TYPE:-VANILLA}"
memory="${MEMORY:-1G}"
printf 'eula=true\n' > /data/eula.txt
cd /data

configure_server_port() {
  if [ ! -f /data/server.properties ]; then
    printf 'server-port=%s\nonline-mode=true\n' "${SERVER_PORT:-25565}" > /data/server.properties
  elif grep -q '^server-port=' /data/server.properties; then
    sed -i "s/^server-port=.*/server-port=${SERVER_PORT:-25565}/" /data/server.properties
  else
    printf 'server-port=%s\n' "${SERVER_PORT:-25565}" >> /data/server.properties
  fi
}

fetch_vanilla_server() {
  local manifest version_url version_json jar_url expected_sha1 actual_sha1
  manifest="$(curl --fail --location --silent --show-error https://piston-meta.mojang.com/mc/game/version_manifest_v2.json)"
  if [ "$version" = "LATEST" ]; then
    version="$(printf '%s' "$manifest" | jq -r '.latest.release')"
  fi
  version_url="$(printf '%s' "$manifest" | jq -r --arg version "$version" '.versions[] | select(.id == $version) | .url' | head -n 1)"
  if [ -z "$version_url" ] || [ "$version_url" = "null" ]; then
    echo "Minecraft version ${version} was not found in Mojang's version manifest." >&2
    exit 1
  fi
  version_json="$(curl --fail --location --silent --show-error "$version_url")"
  jar_url="$(printf '%s' "$version_json" | jq -r '.downloads.server.url')"
  expected_sha1="$(printf '%s' "$version_json" | jq -r '.downloads.server.sha1')"
  curl --fail --location --silent --show-error "$jar_url" --output /data/server.jar
  actual_sha1="$(sha1sum /data/server.jar | cut -d ' ' -f 1)"
  if [ "$actual_sha1" != "$expected_sha1" ] || ! jar tf /data/server.jar >/dev/null 2>&1; then
    echo "Downloaded Minecraft server JAR failed its integrity check." >&2
    exit 1
  fi
}

case "$server_type" in
  VANILLA)
    if [ -f /data/server.jar ] && ! jar tf /data/server.jar >/dev/null 2>&1; then
      mv /data/server.jar "/data/server.jar.invalid.$(date +%s)"
    fi
    if [ ! -s /data/server.jar ]; then
      echo "Downloading official Minecraft Java server ${version}..."
      fetch_vanilla_server
    fi
    configure_server_port
    exec java -Xms"$memory" -Xmx"$memory" -jar /data/server.jar nogui
    ;;

  FABRIC)
    if [ -z "$loader_version" ]; then echo "Fabric loader version is required." >&2; exit 1; fi
    if [ ! -s /data/server.jar ]; then
      echo "Downloading Fabric ${loader_version} for Minecraft ${version}..."
      curl --fail --location --silent --show-error \
        "https://meta.fabricmc.net/v2/versions/loader/${version}/${loader_version}/server/jar" \
        --output /data/server.jar
    fi
    configure_server_port
    exec java -Xms"$memory" -Xmx"$memory" -jar /data/server.jar nogui
    ;;

  FORGE|NEOFORGE)
    if [ -z "$loader_version" ]; then echo "${server_type} loader version is required." >&2; exit 1; fi
    if [ "$server_type" = "FORGE" ]; then
      artifact="forge"
      artifact_version="${version}-${loader_version}"
    else
      artifact="neoforge"
      artifact_version="$loader_version"
      if [ "$version" = "1.20.1" ]; then artifact="forge"; fi
    fi
    if [ "$server_type" = "FORGE" ]; then
      installer="/data/forge-${artifact_version}-installer.jar"
    else
      installer="/data/${artifact}-${artifact_version}-installer.jar"
    fi
    if [ ! -f /data/run.sh ] && ! find /data -maxdepth 1 -name '*universal.jar' -print -quit | grep -q .; then
      if [ "$server_type" = "FORGE" ]; then
        installer_url="https://maven.minecraftforge.net/net/minecraftforge/forge/${artifact_version}/forge-${artifact_version}-installer.jar"
      else
        installer_url="https://maven.neoforged.net/releases/net/neoforged/${artifact}/${artifact_version}/${artifact}-${artifact_version}-installer.jar"
      fi
      echo "Downloading ${server_type} ${loader_version} for Minecraft ${version}..."
      curl --fail --location --silent --show-error "$installer_url" --output "$installer"
      java -jar "$installer" --installServer
      rm -f "$installer"
    fi
    if [ -f /data/run.sh ]; then
      configure_server_port
      printf '%s\n' "-Xms${memory}" "-Xmx${memory}" > /data/user_jvm_args.txt
      chmod +x /data/run.sh
      exec /data/run.sh nogui
    fi
    universal_jar="$(find /data -maxdepth 1 -name '*universal.jar' -print -quit)"
    if [ -z "$universal_jar" ]; then
      echo "${server_type} installer did not produce a server launcher." >&2
      exit 1
    fi
    configure_server_port
    exec java -Xms"$memory" -Xmx"$memory" -jar "$universal_jar" nogui
    ;;

  *)
    echo "Unsupported Minecraft server type: ${server_type}" >&2
    exit 1
    ;;
esac
