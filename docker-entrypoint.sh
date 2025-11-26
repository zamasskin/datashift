#!/bin/sh
set -e

echo "[datashift] Running migrations..."
node build/ace.js migration:run --force

if [ -n "$ADMIN_EMAIL" ] && [ -n "$ADMIN_PASSWORD" ]; then
  echo "[datashift] Ensuring admin user exists..."
  if [ -n "$ADMIN_NAME" ]; then
    node build/ace.js user:create "$ADMIN_EMAIL" -n "$ADMIN_NAME" -p "$ADMIN_PASSWORD"
  else
    node build/ace.js user:create "$ADMIN_EMAIL" -p "$ADMIN_PASSWORD"
  fi
fi

echo "[datashift] Starting server..."
exec node build/bin/server.js