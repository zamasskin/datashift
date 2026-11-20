import { test } from '@japa/runner'
import ace from '@adonisjs/core/services/ace'
import testUtils from '@adonisjs/core/services/test_utils'
import hash from '@adonisjs/core/services/hash'
import User from '#models/user'
import UserCreate from '../../commands/user_create.js'
import UserDelete from '../../commands/user_delete.js'
import UserGet from '../../commands/user_get.js'
import UserVerify from '../../commands/user_verify.js'
import HashTest from '../../commands/hash_test.js'

test.group('CLI commands', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  async function execute(Command: any, args: string[]) {
    const emptyPassword = args.includes('--password=')
    const command = await ace.create(
      Command,
      args
        .filter((arg) => arg !== '--password=')
        .concat(emptyPassword ? ['--password=placeholder'] : [])
    )
    if (emptyPassword) command.password = ''
    const messages: string[] = []
    Object.defineProperty(command, 'logger', {
      value: Object.fromEntries(
        ['info', 'success', 'error'].map((level) => [
          level,
          (message: string) => messages.push(`${level}:${message}`),
        ])
      ),
    })
    await command.exec()
    return messages.join('\n')
  }
  test('create hashes password and refuses duplicate email', async ({ assert }) => {
    const args = ['cli@example.test', '--full-name=CLI', '--password=password123']
    assert.include(await execute(UserCreate, args), 'User created')
    const user = await User.findByOrFail('email', 'cli@example.test')
    assert.equal(user.fullName, 'CLI')
    assert.equal(user.role, 'admin')
    assert.isTrue(await hash.verify(user.password, 'password123'))
    assert.include(await execute(UserCreate, args), 'already exists')
    assert.lengthOf(await User.all(), 1)
  })
  test('get reports present and missing users', async ({ assert }) => {
    await User.create({ email: 'cli@example.test', password: 'password123' })
    assert.include(await execute(UserGet, ['cli@example.test']), 'Found user')
    assert.include(await execute(UserGet, ['missing@example.test']), 'No user found')
  })
  test('verify handles correct, wrong, empty and missing credentials', async ({ assert }) => {
    await User.create({ email: 'cli@example.test', password: 'password123' })
    assert.include(
      await execute(UserVerify, ['cli@example.test', '--password=password123']),
      'Password matches'
    )
    assert.include(
      await execute(UserVerify, ['cli@example.test', '--password=wrong']),
      'Password does not match'
    )
    assert.include(
      await execute(UserVerify, ['cli@example.test', '--password=']),
      'Password is required'
    )
    assert.include(
      await execute(UserVerify, ['missing@example.test', '--password=password123']),
      'No user found'
    )
  })
  test('delete by id or email and handle missing user', async ({ assert }) => {
    const user = await User.create({ email: 'cli@example.test', password: 'password123' })
    assert.include(await execute(UserDelete, [`--id=${user.id}`, '--yes']), 'Deleted user')
    assert.isNull(await User.find(user.id))
    assert.include(await execute(UserDelete, ['missing@example.test', '--yes']), 'No user found')
    const next = await User.create({ email: 'next@example.test', password: 'password123' })
    await execute(UserDelete, [next.email, '--yes'])
    assert.isNull(await User.find(next.id))
  })
  test('hash command generates and verifies hashes', async ({ assert }) => {
    assert.include(await execute(HashTest, ['--password=password123']), 'Verify OK')
    const hashed = await hash.make('password123')
    assert.include(
      await execute(HashTest, ['--password=password123', `--hash=${hashed}`]),
      'Verify OK (existing hash)'
    )
    assert.include(
      await execute(HashTest, ['--password=wrong', `--hash=${hashed}`]),
      'Verify FAIL (existing hash)'
    )
    assert.include(await execute(HashTest, ['--password=']), 'Password is required')
  })
})
