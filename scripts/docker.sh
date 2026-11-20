#!/bin/sh
set -eu

project_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$project_dir"

init_env() {
  if [ -f .env.docker ]; then
    return
  fi
  command -v openssl >/dev/null 2>&1 || {
    echo "OpenSSL is required to generate Docker secrets." >&2
    exit 1
  }
  app_key=$(openssl rand -hex 32)
  db_password=$(openssl rand -hex 32)
  root_password=$(openssl rand -hex 32)
  config=$(sed -e "s/^APP_KEY=$/APP_KEY=$app_key/" \
    -e "s/^DB_PASSWORD=$/DB_PASSWORD=$db_password/" \
    -e "s/^MYSQL_ROOT_PASSWORD=$/MYSQL_ROOT_PASSWORD=$root_password/" .env.docker.example)
  # Refuse to overwrite an existing file, including during concurrent launches.
  (umask 077; set -C; printf '%s\n' "$config" > .env.docker)
  echo "Created .env.docker with random secrets (local HTTP settings)." >&2
}

if [ "$#" -eq 0 ]; then
  set -- up -d --build --wait
fi
case "$1" in
  init) init_env; exit 0 ;;
  up) init_env ;;
esac
if [ ! -f .env.docker ]; then
  echo "Run sh scripts/docker.sh init first." >&2
  exit 1
fi
exec docker compose --project-directory "$project_dir" --env-file .env.docker -f docker-compose.yml "$@"
