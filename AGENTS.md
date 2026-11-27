# Project instructions

## Browser verification

- Use **Playwright MCP** for browser interaction and UI verification in this project. Do not use the built-in browser or native Computer Use unless the user explicitly asks for it.
- The local Docker application is at `http://127.0.0.1:3333`. Browser tests run a separate application at `http://127.0.0.1:3334`.
- Sign in to the local application with the dedicated `test@example.com` account. Read its password from `.codex/test-account.env`; this file is local, ignored by Git, and must not be printed or committed.
- The user authorizes using this account for local UI verification. If the account does not exist, create it through the existing `user:create` CLI command, using the credentials from `.codex/test-account.env`. Do not replace or reset an existing user's password.
- For the Docker application, run the CLI inside the application container so it uses the correct database:

  ```sh
  . ./.codex/test-account.env
  docker compose --env-file .env.docker exec -T adonis_app node ace user:create "$DATASHIFT_TEST_EMAIL" --full-name "Playwright Test" --password "$DATASHIFT_TEST_PASSWORD"
  ```

- For a locally running Node application, use `node ace user:create` with the same arguments. Do not use `user:get` to check existence: it prints a password hash.
- Validate visible behavior in Playwright after making UI changes. For the Docker deployment, rebuild with `sh scripts/docker.sh` before verifying. Keep generated `public/assets/` out of the Docker build context so stale local bundles cannot overwrite the new image's assets.
- Project Playwright MCP settings are in `.codex/config.toml`. Tool access does not authorize unrelated actions or changes to real user data.
