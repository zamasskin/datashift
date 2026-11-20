#!/bin/sh
set -eu

project_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$project_dir"

check_existing_database() {
  # Let Compose resolve the project name, including COMPOSE_PROJECT_NAME in .env.
  # Placeholder secrets allow config validation before .env.docker exists.
  compose_config=$(APP_KEY=volume-check DB_PASSWORD=volume-check MYSQL_ROOT_PASSWORD=volume-check \
    docker compose --project-directory "$project_dir" -f docker-compose.yml config --format yaml)
  project_name=$(printf '%s\n' "$compose_config" | sed -n 's/^name: //p' | tr -d "\"'")
  if [ -z "$project_name" ]; then
    echo "Could not resolve the Compose project name; refusing to generate Docker secrets." >&2
    exit 1
  fi
  # Listing (rather than inspecting) distinguishes an absent volume from daemon errors.
  existing_volumes=$(docker volume ls \
    --filter "label=com.docker.compose.project=$project_name" \
    --filter 'label=com.docker.compose.volume=dbdata' --format '{{.Name}}')
  if [ -n "$existing_volumes" ]; then
    cat >&2 <<'EOF'
An existing MySQL dbdata volume was found. No Docker secrets were generated.
Copy .env.docker.example to .env.docker and transfer the original APP_KEY,
DB_USER, DB_PASSWORD, DB_DATABASE, and MYSQL_ROOT_PASSWORD from .env (or your
previous deployment environment). Preserve COMPOSE_PROJECT_NAME if it was set.
Previous Compose defaults, when unset/empty: DB_USER=app, DB_PASSWORD=app,
DB_DATABASE=app, MYSQL_ROOT_PASSWORD=root. Use the actual database credentials.
Then rerun sh scripts/docker.sh. Do not delete dbdata to reset credentials.
EOF
    exit 1
  fi
}

init_env() {
  if [ -f .env.docker ]; then
    return
  fi
  check_existing_database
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
