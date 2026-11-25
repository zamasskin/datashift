# DataShift

DataShift is a Node.js + React + Vite application for configuring and monitoring data migrations and sources. This README covers project overview, local setup, available scripts, and development tips.

## Overview

- Frontend: `React` + `Inertia` with `Vite` for bundling and HMR.
- UI: `Tailwind`, `Radix UI`, `Lucide/Tabler` icons.
- Databases: MySQL, PostgreSQL, SQLite supported.
- Testing: `@japa/*` for unit/integration and `Playwright` for e2e.

## Current Capabilities

- Migrate and monitor data between systems.
- Separate sources (`/sources`) for reading and destinations (`/destinations`) for writing. Each has its own records, settings and management screen; save mappings reference `destinationId`.
- Database connectors: MySQL, PostgreSQL, SQLite.
- Global search across navigation, migrations, sources, and errors.
- Notifications center with mute and clear-all actions.

When upgrading from shared connections, run `node ace migration:run` before starting the new version. The split migration copies existing connections to destinations with the same IDs and updates saved write mappings. Read configurations retain their source IDs. SQLite files are shared initially; deleting one connection preserves a file still referenced by another connection.

## JavaScript functions

Add a **Function** block to run JavaScript with `async/await` and `fetch`.
Define `export async function main()` (or `function main()`). Its return value
is the JSON result directly; no `{ data: ... }` wrapper is required.
`getBlock("id")` returns a previous
block's `{ id, label, type, data }`; `datasets["id"]` returns its data directly.
Every preceding block is a dependency. SQL sources are provided as the current
batch of rows, not all pages combined. Use **Refresh previous block data** in
the editor to populate field completion from previews.

```js
export async function main() {
  const rows = getBlock('products').data
  return rows.filter((row) => row.active)
}
```

Object arrays can be merged, modified and written to destinations. In Merge,
expand the JSON tree to select a nested array, including paths through array
elements such as `data.groups[0].items`. Numeric indexes select that exact
element on every run; they do not collect arrays from all elements.

The editor uses Monaco with JavaScript diagnostics, formatting, signature help
and completion inferred from previous results. The data browser inserts field
references at the cursor. Declarations bundled with allowed npm packages are
loaded for module completion. Existing function bodies remain executable;
opening and saving one in the editor converts it to `main` without changing
its result.

Use `await loadModule('moment')` for installed, allowed npm packages. To add a
package, run `npm install --save <package>`, commit both package manifests, add
its name to `functions.modules` in `config/datashift.ts`, then rebuild Docker
with `sh scripts/docker.sh`. ESM named exports and CommonJS default exports
are supported. Only production dependencies are installed in the Docker image.

Functions run in fresh Node.js processes with a 30-second deadline, a 128 MiB
V8 heap limit and a 10 MiB input/result transfer limit, configurable in
`config/datashift.ts`. Code has the application's container permissions;
this feature is intended for trusted authors, not as a security sandbox.

## Planned Connectors

- REST API
- SOAP
- GraphQL

## Prerequisites

- Node.js 20+ (recommended) and npm 10+.
- A database if you plan to run migrations (Postgres/MySQL/SQLite).
- Recommended: modern browser with JS enabled for HMR.

## Quick Start

1. Install dependencies
   - `npm install`

2. Configure environment
   - Copy example env: `cp .env.example .env` (if present)
   - Generate app key: `node ace generate:key` (writes `APP_KEY` into `.env`)
   - Configure database connection in `.env` if you plan to run migrations

3. Run database migrations (optional, if the app uses DB tables)
   - `node ace migration:run`

4. Start development server with HMR
   - `npm run dev`
   - The server prints a local URL (e.g., `http://localhost:52944`). Open it in the browser.

## Scripts

### SQLite migration demo

After creating an admin, seed a source with five products, an empty destination, and a ready-to-run migration:

```sh
npm run demo:sqlite
# Run the transfer and compare all rows immediately:
npm run demo:sqlite -- --verify
```

The command prints the migration URL and file paths. Repeated runs update rows by `id`; reseeding preserves existing rows and migration settings. The files are stored under `data/sqlite-demo/user-<id>/`. To run it in Docker:

```sh
sh scripts/docker.sh
sh scripts/docker.sh exec adonis_app node ace demo:sqlite --verify
```

The application database remains MySQL in Docker. To verify the schema migration and SQLite-to-SQLite data transfer without MySQL, run `npm run test:migrations:sqlite`. These tests use an in-memory application database and temporary SQLite connector files.

- `npm run dev` — Start development server with HMR (`node ace serve --hmr`).
- `npm run build` — Build server and frontend (`node ace build`).
- `npm start` — Run the built server (`node bin/server.js`).
- `npm run test` — Run unit/integration tests (Japa).
- `npm run e2e` — Run Playwright end-to-end tests (headless).
- `npm run e2e:headed` — Run Playwright tests in headed mode.
- `npm run lint` — Lint with ESLint.
- `npm run format` — Format with Prettier.
- `npm run typecheck` — Type-check with TypeScript.

## Docker

Requires a running Docker Engine/Desktop with Docker Compose v2 supporting `up --wait`,
and OpenSSL (included on macOS and most Linux distributions). No host Node.js or MySQL is needed.

```sh
sh scripts/docker.sh
```

For a fresh installation, the launcher creates `.env.docker` with random
application/database secrets on first launch, builds the image, waits for MySQL, applies migrations, and waits for the app
to become healthy. Open **http://localhost:3333/setup** to create the first admin.
The initial setup is available until the first user exists; complete it before
exposing the app to other people.

### Upgrading an existing Docker installation

If `.env.docker` is missing and the current Compose project already has a `dbdata`
volume, the launcher stops before generating secrets or starting containers.
MySQL keeps the credentials stored in that volume.

1. Copy the template: `cp .env.docker.example .env.docker`.
2. Transfer the original `APP_KEY`, `DB_USER`, `DB_PASSWORD`, `DB_DATABASE`, and
   `MYSQL_ROOT_PASSWORD` from `.env` or the previous deployment environment.
   Preserve `COMPOSE_PROJECT_NAME` too if it was set. For values that were unset
   or empty, the previous Compose defaults were `app` for the database user,
   password, and name, and `root` for the MySQL root password. Use the credentials
   actually used to initialize MySQL; do not generate replacement passwords.
3. Protect the file: `chmod 600 .env.docker`, then run `sh scripts/docker.sh`.

Keep `dbdata` and your original `.env` during this migration. If `.env.docker`
was already generated with new secrets for an existing volume, correct its
credentials and `APP_KEY` before restarting.

### One configuration file

All user-adjustable Docker settings live in **`.env.docker`**, documented by
`.env.docker.example`. The development `.env` is not loaded into containers.
Compose only maps the shared database credentials to MySQL's variable names and
sets internal addresses (`mysql:3306`, `0.0.0.0:3333`) and production mode.
Exported shell variables take precedence over the Docker env file, as with Compose.

To customize settings before the first start:

```sh
sh scripts/docker.sh init
# Edit .env.docker, then:
sh scripts/docker.sh
```

- `PORT` changes the host port; the container always listens on port `3333`.
- `BIND_ADDRESS=127.0.0.1` limits access to this machine. To expose the app, set
  an appropriate interface address and configure HTTPS.
- The generated file explicitly sets `SESSION_COOKIE_SECURE=false` for local HTTP.
  **Set it to `true` behind an HTTPS proxy**, for both session and CSRF cookies.
  Compose defaults to `true` when the setting is absent.
- `DB_USER`, `DB_DATABASE`, `DB_PASSWORD` configure both services. `DB_USER` must
  be a non-root account. `MYSQL_ROOT_PASSWORD` is only passed to MySQL.
- `LOG_LEVEL`, `TZ`, `DATASHIFT_PREVIEW_LIMIT`, `DATASHIFT_RUN_LIMIT` configure
  application behavior.

Keep `.env.docker` backed up securely: the launcher never overwrites it or rotates
its secrets. MySQL initialization settings only apply to an empty database volume;
changing passwords in this file does not change users in an existing database.
Use the wrapper for all commands so the same configuration file is always loaded.

```sh
sh scripts/docker.sh logs -f adonis_app
sh scripts/docker.sh ps
sh scripts/docker.sh down
sh scripts/docker.sh up -d --build --wait
```

For direct Compose usage, pass `--env-file .env.docker` explicitly:
`docker compose --env-file .env.docker up -d --build --wait`.

MySQL (`dbdata`), uploaded avatars (`uploads`), and SQLite sources stored under
`/app/data` (`data`) use persistent named volumes. Use paths like `/app/data/source.sqlite`
for SQLite connectors inside Docker. Existing host files in `data/` and
`public/uploads/` are not copied into the image; import them into the volumes if
needed. `down` preserves volumes; **`down -v` deletes their data**. Back up all
three volumes along with `.env.docker` before moving the installation.

The app runs in production mode and migrations run before every server start.
MySQL is available only on the internal Compose network. If startup fails, inspect
`sh scripts/docker.sh logs mysql adonis_app`.

## Project Structure

- `app/` — Server-side application files (controllers, middleware, services, models).
- `inertia/` — React frontend components and hooks.
  - `inertia/components/` — UI components.
- `start/` — Server boot files and route registration.
- `database/` — Migrations/seeders (if used).

### Built-in modules

The migration editor and runner use explicit module registries. Dataset implementations live in `app/modules/<type>/server.ts`; their cards and editors live in `inertia/modules/<type>/`. `app/modules/registry.ts` selects execution modules by saved `type`, while `inertia/modules/registry.tsx` supplies the matching UI. SQL writing is a sink module in `app/modules/sql/sink.ts`. Database connection forms and their UI registry live in `inertia/modules/connections/`.

To add a dataset step, define its saved configuration type, implement `DatasetModule.execute`, register it in both registries, and add its card and editor. To add a sink, implement `SinkModule.write` and register it in the server registry. The existing migration JSON format and type IDs remain the compatibility boundary. Old import paths in `app/services/` and `inertia/components/migrations/` re-export the moved implementations.

## Tests

Use Node.js 22 and install dependencies with `npm ci` so the installed AdonisJS
versions match the lockfile. Configure the required variables from `.env.example`.
CI supplies these variables directly.

| Command                   | Checks                                                          |
| ------------------------- | --------------------------------------------------------------- |
| `npm test`                | Unit tests and application integration tests                    |
| `npm run test:unit`       | Transformations, parameters, SQL parsing, stores and SSE        |
| `npm run test:functional` | HTTP, database operations, migration runner, scheduler and CLI  |
| `npm run test:coverage`   | Tests with HTML, LCOV and JSON reports in `coverage/`           |
| `npm run test:scripts`    | Docker helper scripts                                           |
| `npm run e2e`             | Browser login, access control and authenticated page navigation |
| `npm run test:all`        | Coverage, scripts and browser tests                             |

Application tests always use an in-memory SQLite database, run the real schema
migrations, and roll back database changes after each integration test. SQL fixture
files live in temporary directories. Browser tests build the frontend and start
their own server on `127.0.0.1:3334` with an in-memory database and a disposable
admin account. They refuse to reuse an existing server.

Install the browser once with `npx playwright install chromium`. To use an already
installed Chrome locally, run `PLAYWRIGHT_CHANNEL=chrome npm run e2e`.

Coverage includes `app/` (excluding type-only interfaces), `commands/`, and
`inertia/store/`. Minimum gates are 80% lines/statements, 85% functions, and 75%
branches. Open `coverage/index.html` to inspect uncovered paths. React views are
checked through Playwright; their coverage is not included in these percentages.
SQLite integration tests execute real SQL. MySQL, PostgreSQL, and ClickHouse tests
check driver contracts with test doubles, including generated SQL, bound values,
batching, and connection cleanup; they do not establish compatibility with a live
server. Upload error paths, every UI interaction, and all external database/server
versions are not exhaustively covered. These gates are a regression baseline,
not a claim of 100% project coverage.

GitHub Actions runs type checking, lint, coverage, script tests and browser tests,
and uploads coverage and browser failure artifacts.

## Development Tips

- Common commands:
  - Restart dev server: `Ctrl+C` then `npm run dev`
  - Run unit tests: `npm run test`
  - Run E2E tests: `npm run e2e` or `npm run e2e:headed`
  - Lint & format: `npm run lint` and `npm run format`

## Build & Deploy

- Build the project for production:
  - `npm run build`

- Start the built server:
  - `npm start`

- Recommended environment vars for production:
  - `NODE_ENV=production`
  - `APP_KEY` (generated via `node ace generate:key`)
  - Database connection settings if applicable.

## Contributing

- Follow existing code style and component patterns.
- Run `npm run lint` and `npm run format` before submitting changes.

## License

License: MIT. See `LICENSE` for the full text.
