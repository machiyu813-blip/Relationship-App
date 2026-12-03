const test = require('node:test')
const assert = require('node:assert/strict')
const { notifyCommittedOrder } = require('../cloudfunctions/coupleApi/notificationHook')
test('only successful committed order writes can trigger notification dispatch', async () => {
  const calls = []
  const cloud = { callFunction: async (p) => { calls.push(p); throw Error('offline') } }
  const env = { COUPLE_NOTIFICATIONS_ENABLED: 'true', COUPLE_NOTIFICATION_DISPATCH_KEY: 'k'.repeat(32) }
  const event = { action: 'createRewardOrder' }
  await notifyCommittedOrder(cloud, event, { ok: false }, env)
  await notifyCommittedOrder(cloud, { action: 'getRewardOrderDetail' }, { ok: true }, env)
  await notifyCommittedOrder(cloud, event, { ok: true, data: { orderId: 'one' } }, {})
  assert.equal(calls.length, 0)
  await notifyCommittedOrder(cloud, event, { ok: true, data: { orderId: 'one' } }, env)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'coupleNoticeV2')
  assert.equal(calls[0].data.payload.orderId, 'one')
  assert.equal(calls[0].data.action, 'dispatch')
})
