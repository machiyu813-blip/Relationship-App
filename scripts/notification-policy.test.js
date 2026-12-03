const test = require('node:test')
const assert = require('node:assert/strict')
const { planNotification, classifySendResult, buildTemplateData } = require('../cloudfunctions/information/notificationPolicy')
const config = { enabled: true, enabledAt: 100, maxAgeMs: 86400000, templates: {
  created: { templateId: 'new', version: '1', fields: { thing1: 'product', name2: 'contact', time3: 'time', thing4: 'remark' } },
  status: { templateId: 'state', version: '1', fields: { thing1: 'product', phrase2: 'status', time3: 'time', thing4: 'remark' } },
} }
const order = { _id: 'order1', requesterRole: 'ta', fulfillerRole: 'me', rewardName: '奶茶', status: 'pending' }
function event(action, actorRole = 'ta') { return { _id: action, type: 'order', sourceId: 'order1', action, actorRole, createdAt: 200 } }

test('new order recipient is fulfiller while terminal response goes to requester', () => {
  assert.equal(planNotification(event('created'), order, config, {}, 300).recipientRole, 'me')
  assert.equal(planNotification(event('completed', 'me'), { ...order, status: 'completed' }, config, {}, 300).recipientRole, 'ta')
})
test('self events, disabled sending and old backlog never become jobs', () => {
  assert.equal(planNotification(event('created', 'me'), { ...order, requesterRole: 'me' }, config, {}, 300).skip, 'self')
  assert.equal(planNotification(event('created'), order, { ...config, enabled: false }, {}, 300).skip, 'disabled')
  assert.equal(planNotification({ ...event('created'), createdAt: 50 }, order, config, {}, 300).skip, 'historical')
})
test('acceptance remains in app to reserve one-time authorization for final result', () => {
  assert.equal(planNotification(event('accepted', 'me'), { ...order, status: 'accepted' }, config, {}, 300).skip, 'in_app')
  assert.equal(planNotification(event('created'), { ...order, status: 'completed' }, config, {}, 300).skip, 'superseded')
})
test('quiet hours defer only unexpired real events without changing recipients', () => {
  const night = Date.parse('2026-11-25T16:00:00Z')
  const result = planNotification({ ...event('created'), createdAt: night }, order, config,
    { quietEnabled: true, quietStart: 23, quietEnd: 7 }, night)
  assert.equal(result.recipientRole, 'me')
  assert.equal(new Date(result.nextAttemptAt).toISOString(), '2026-11-25T23:00:00.000Z')
})
test('unknown send outcome never retries and quota rejection is terminal', () => {
  assert.equal(classifySendResult(new Error('socket timed out'), 1).status, 'unknown')
  assert.equal(classifySendResult({ errCode: 43101 }, 1).status, 'no_authorization')
  assert.equal(classifySendResult({ errCode: 43108 }, 1).status, 'retry')
  assert.equal(classifySendResult({ errCode: 43108 }, 3).status, 'failed')
  assert.equal(classifySendResult({ errCode: 0 }, 1).status, 'submitted')
})
test('template data contains only configured typed fields and legal short values', () => {
  const values = buildTemplateData(config.templates.status, event('completed'), order, '鸭鸭')
  assert.equal(values.phrase2.value, '已完成')
  assert.match(values.time3.value, /^1970-01-01 08:00$/)
  assert.equal(Object.keys(values).length, 4)
  assert.throws(() => buildTemplateData({ fields: { enum1: 'status' } }, event('completed'), order, '鸭鸭'), /字段/)
})
