#!/usr/bin/env sh
set -eu

project_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
export HOST_PROJECT_DIR=${HOST_PROJECT_DIR:-$project_root}
export HOST_UID=${HOST_UID:-$(id -u)}
export HOST_GID=${HOST_GID:-$(id -g)}

if [ -n "${DOCKER_SOCKET:-}" ]; then
  socket_path=$DOCKER_SOCKET
else
  docker_host=${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}
  case "$docker_host" in
    unix://*) socket_path=${docker_host#unix://} ;;
    *)
      echo "Docker must use a local Unix socket to mount it into the API container." >&2
      echo "Set DOCKER_SOCKET to the host socket path and try again." >&2
      exit 1
      ;;
  esac
fi

if [ ! -S "$socket_path" ]; then
  echo "Docker socket not found: $socket_path" >&2
  echo "Check 'docker context inspect' or set DOCKER_SOCKET to the active socket path." >&2
  exit 1
fi

export DOCKER_SOCKET="$socket_path"
echo "Using Docker socket: $DOCKER_SOCKET"
exec docker compose up --build --force-recreate --renew-anon-volumes "$@"
