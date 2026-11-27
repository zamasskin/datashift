import { test } from '@japa/runner'
import { EventEmitter } from 'node:events'
import { DateTime } from 'luxon'
import emitter from '@adonisjs/core/services/emitter'
import StreamsController from '#controllers/streams_controller'
import { EventCreate, EventUpdate, EventsCleared } from '#events/event'
import { MigrationRunChange } from '#events/migration'

test('SSE sends only owner notifications and releases listeners on close', async ({
  assert,
  cleanup,
}) => {
  const writes: string[] = []
  const headers: Record<string, string> = {}
  const socket = new EventEmitter() as any
  socket.setHeader = (key: string, value: string) => {
    headers[key] = value
  }
  socket.flushHeaders = () => {}
  socket.write = (value: string) => writes.push(value)
  let ended = false
  socket.end = () => {
    ended = true
  }
  cleanup(() => socket.emit('close'))
  await new StreamsController().stream({
    response: { response: socket },
    auth: { user: { id: 1 } },
  } as any)
  assert.equal(headers['Content-Type'], 'text/event-stream')
  const event = {
    id: 10,
    userId: 1,
    type: 'notify',
    message: 'hello',
    muted: false,
    createdAt: DateTime.fromISO('2026-01-01T00:00:00Z'),
  } as any
  await emitter.emit(EventCreate, new EventCreate({ ...event, userId: 2 }))
  await emitter.emit(EventUpdate, new EventUpdate({ ...event, userId: 2 }))
  await emitter.emit(EventsCleared, new EventsCleared(2, 3))
  assert.deepEqual(writes, [])
  await emitter.emit(EventCreate, new EventCreate(event))
  await emitter.emit(EventUpdate, new EventUpdate(event))
  await emitter.emit(EventsCleared, new EventsCleared(1, 3))
  await emitter.emit(
    MigrationRunChange,
    new MigrationRunChange({ id: 5, status: 'running' } as any)
  )
  assert.lengthOf(writes, 4)
  assert.include(writes[0], 'event: notification_create\ndata: ')
  assert.include(writes[1], 'event: notification_update\ndata: ')
  assert.include(writes[2], 'data: {"updated":3}')
  assert.include(writes[3], 'event: migration_run\ndata: ')
  socket.emit('close')
  assert.isTrue(ended)
  await emitter.emit(EventCreate, new EventCreate(event))
  assert.lengthOf(writes, 4)
})
