const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
function load(api, notices = {}) {
  const module = { exports: {} }
  vm.runInNewContext(fs.readFileSync('miniprogram/pages/ActivityDetail/order.js', 'utf8'), {
    module, Date, require: (name) => name.endsWith('coupleApi') ? api : name.endsWith('notifications')
      ? notices : { newRequestId: () => 'request' },
  })
  return module.exports
}
test('cold notification route loads order before marking it read and hides unavailable actions', async () => {
  const calls = []
  const now = Date.now()
  const helper = load({
    getRewardOrderDetail: async (p) => { calls.push(p.orderId); return { ok: true, data: { serverNow: now, order: {
      _id: 'o', status: 'pending', requesterRole: 'ta', rewardName: '奶茶', createdAt: now - 1800000, points: 10,
      preferences: { sweetness: '半糖', notes: '今晚' }, readBy: [],
    } } } }, markRewardOrderRead: async () => { calls.push('read'); return { ok: true } },
  }, { getOrderNotificationStatus: async () => { throw Error('notification offline') } })
  const page = { route: { id: 'o', type: 'order' }, data: {}, setData(data) { Object.assign(this.data, data) } }
  await helper.loadOrder.call(page, { isCurrent: () => true }, { role: 'ta' })
  assert.deepEqual(calls, ['o', 'read'])
  assert.equal(page.data.order.canCancel, false)
  assert.equal(page.data.order.canUnable, false)
  assert.equal(page.data.order.preferenceRows.length, 2)
  assert.equal(page.data.order.rewardName, '奶茶')
})
test('order read finishing after page hide cannot mark read or restore content', async () => {
  const helper = load({ getRewardOrderDetail: async () => ({ ok: true, data: {} }), markRewardOrderRead: () => assert.fail() })
  const page = { route: { id: 'o' }, setData: () => assert.fail() }
  await helper.loadOrder.call(page, { isCurrent: () => false }, { role: 'me' })
})
