const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  readFileSync,
  existsSync,
  statSync,
  rmSync,
} = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { test } = require('node:test')

function fixture(t, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'datashift-docker-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'scripts'))
  mkdirSync(join(dir, 'bin'))
  for (const file of ['scripts/docker.sh', '.env.docker.example', 'docker-compose.yml']) {
    copyFileSync(join(__dirname, '..', file), join(dir, file))
  }
  writeFileSync(
    join(dir, 'bin/docker'),
    `#!/bin/sh
printf '%s\\n' "$*" >> "$MOCK_LOG"
case "$*" in
  *'config --format yaml')
    [ "\${MOCK_CONFIG_ERROR:-0}" = 0 ] || exit 1
    printf '%s\\n' "\${MOCK_CONFIG:-name: test-project}"
    ;;
  'volume ls '*)
    [ "\${MOCK_VOLUME_ERROR:-0}" = 0 ] || exit 1
    [ -z "\${MOCK_VOLUME:-}" ] || printf '%s\\n' "$MOCK_VOLUME"
    ;;
esac
exit 0
`,
    { mode: 0o755 }
  )
  const config = join(dir, '.env.docker')
  const log = join(dir, 'docker.log')
  return {
    config,
    commands: () => (existsSync(log) ? readFileSync(log, 'utf8') : ''),
    run: (...args) =>
      spawnSync('sh', [join(dir, 'scripts/docker.sh'), ...args], {
        cwd: tmpdir(),
        env: {
          ...process.env,
          PATH: join(dir, 'bin') + ':' + process.env.PATH,
          MOCK_LOG: log,
          ...env,
        },
        encoding: 'utf8',
      }),
  }
}

for (const args of [[], ['init'], ['up', '-d']]) {
  test(`existing dbdata blocks secret generation: ${args.join(' ') || 'default'}`, (t) => {
    const f = fixture(t, { MOCK_VOLUME: 'test-project_dbdata' })
    const result = f.run(...args)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /original APP_KEY/)
    assert.match(result.stderr, /DB_PASSWORD/)
    assert.equal(existsSync(f.config), false)
    assert.doesNotMatch(f.commands(), /--env-file/)
    assert.match(f.commands(), /label=com.docker.compose.project=test-project/)
    assert.match(f.commands(), /label=com.docker.compose.volume=dbdata/)
  })
}

test('fresh installation generates private secrets and starts Compose', (t) => {
  const f = fixture(t)
  assert.equal(f.run().status, 0)
  const config = readFileSync(f.config, 'utf8')
  for (const key of ['APP_KEY', 'DB_PASSWORD', 'MYSQL_ROOT_PASSWORD']) {
    assert.match(config, new RegExp(`^${key}=[a-f0-9]{64}$`, 'm'))
  }
  assert.equal(statSync(f.config).mode & 0o777, 0o600)
  assert.match(f.commands(), /--env-file .env.docker -f docker-compose.yml up -d --build --wait/)
})

test('existing Docker configuration is preserved and skips initialization', (t) => {
  const f = fixture(t, { MOCK_VOLUME: 'test-project_dbdata' })
  const original = 'APP_KEY=original\nDB_PASSWORD=original\n'
  writeFileSync(f.config, original)
  assert.equal(f.run('init').status, 0)
  assert.equal(f.commands(), '')
  assert.equal(f.run('up', '-d').status, 0)
  assert.equal(readFileSync(f.config, 'utf8'), original)
  assert.doesNotMatch(f.commands(), /volume ls|config --format/)
})

for (const env of [
  { MOCK_VOLUME_ERROR: '1' },
  { MOCK_CONFIG_ERROR: '1' },
  { MOCK_CONFIG: 'services: {}' },
]) {
  test(`failed volume check refuses to generate secrets: ${JSON.stringify(env)}`, (t) => {
    const f = fixture(t, env)
    assert.notEqual(f.run('init').status, 0)
    assert.equal(existsSync(f.config), false)
  })
}

test('quoted Compose project name is used in the volume filter', (t) => {
  const f = fixture(t, { MOCK_CONFIG: 'name: "123"', MOCK_VOLUME: '123_dbdata' })
  assert.notEqual(f.run('init').status, 0)
  assert.match(f.commands(), /label=com.docker.compose.project=123 /)
  assert.equal(existsSync(f.config), false)
})
