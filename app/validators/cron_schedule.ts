import vine from '@vinejs/vine'

const time = () => vine.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const days = () => vine.array(vine.enum(['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su']))
export const cronScheduleValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(1).maxLength(128),
    migrationId: vine
      .number()
      .withoutDecimals()
      .min(1)
      .exists({ table: 'migrations', column: 'id' }),
    isActive: vine.boolean(),
    config: vine.union([
      vine.union.if(
        (value) => vine.helpers.isObject(value) && value.type === 'interval',
        vine.object({
          type: vine.literal('interval'),
          count: vine.number().min(1).withoutDecimals().max(2147483647),
          units: vine.enum(['s', 'm', 'h']),
        })
      ),
      vine.union.if(
        (value) => vine.helpers.isObject(value) && value.type === 'interval-time',
        vine.object({
          type: vine.literal('interval-time'),
          timeUnits: vine.number().min(1).withoutDecimals().max(2147483647),
          timeStart: time(),
          timeEnd: time(),
          days: days(),
        })
      ),
      vine.union.if(
        (value) => vine.helpers.isObject(value) && value.type === 'time',
        vine.object({ type: vine.literal('time'), time: time(), days: days() })
      ),
    ]),
  })
)
