const assert = require('node:assert/strict')
const test = require('node:test')
const { harness, duck, owner } = require('./order-test-harness')

test('same order command racing itself produces one charge, event and result', async () => {
  const h = harness()
  const payload = { rewardKey: 'dessert-egg-tart', requestId: 'r1' }
  const [first, second] = await Promise.all([h.call('createRewardOrder', duck, payload), h.call('createRewardOrder', duck, payload)])
  assert.ok(first.ok)
  assert.equal(first.data.orderId, second.data.orderId)
  assert.equal(Object.keys(h.state().PointHistory).length, 1)
  const events = Object.values(h.state().ActivityEvents)
  assert.equal(events.length, 1)
  assert.deepEqual([events[0].sourceId, events[0].actorRole, events[0].recipientRole], [first.data.orderId,'ta','me'])
  assert.equal((await h.call('createRewardOrder', duck, { ...payload, preferences: { notes: 'changed' } })).error.code, 'REQUEST_CONFLICT')
})

test('failing to persist an event rolls back order and balance', async () => {
  const h = harness({}, { failAt: 'ActivityEvents' })
  assert.equal((await h.call('cancelRewardOrder')).ok, false)
  assert.equal(h.state().RewardOrders.order.status, 'pending')
  assert.equal(h.state().PointAccounts.account.reservedPoints, 120)
})

test('favorite uses current reward and reusable preferences only, isolated by role', async () => {
  const h = harness()
  const payload = { rewardKey: 'dessert-egg-tart', points: 1, preferences: { store:'bakery', notes:'private', deliveryWindow:'old', points:1 } }
  assert.ok((await h.call('saveFavoriteOrder', duck, payload)).ok)
  const { items } = (await h.call('listFavoriteOrders', duck)).data
  assert.deepEqual(JSON.parse(JSON.stringify(items[0].preferences)), { store:'bakery' })
  assert.equal(items[0].points, undefined)
  assert.equal((await h.call('listFavoriteOrders', owner)).data.items.length, 0)
  assert.equal((await h.call('saveFavoriteOrder', duck, { rewardKey:'gone' })).ok, false)
})

test('task confirmation and bonus writes credit once with transaction rollback', async () => {
  for (const failAt of ['', 'PointHistory']) {
    const h = harness({}, { failAt })
    h.state().Tasks.t1 = { _id:'t1', performerRole:'ta', confirmerRole:'me', points: 5, status:'submitted' }
    const cmd = { taskId:'t1' }
    const bonus = { requestId:'b1', toRole:'ta', points:5, reason:'thanks' }
    for (const [action, payload] of [['confirmTask',cmd],['createBonusEntry',bonus]]) {
      const results = await Promise.all([h.call(action, owner, payload), h.call(action, owner, payload)])
      assert.equal(results.every(r => r.ok === !failAt), true, action)
    }
    assert.equal(h.state().PointAccounts.account.availablePoints, failAt ? 80 : 90)
    assert.equal(h.state().Tasks.t1.status, failAt ? 'submitted' : 'confirmed')
    assert.equal(Object.keys(h.state().BonusEntries).length, failAt ? 0 : 1)
  }
})

test('only the creator can cancel an unfinished task', async () => {
  const h = harness()
  h.state().Tasks.t1 = { _id:'t1', creatorRole:'ta', status:'open' }
  assert.equal((await h.call('cancelTask', owner, { taskId:'t1' })).ok, false)
  assert.equal((await h.call('cancelTask', duck, { taskId:'t1' })).ok, true)
  assert.equal(h.state().Tasks.t1.status,'canceled')
  h.state().Tasks.t1.status = 'confirmed'
  assert.equal((await h.call('cancelTask', duck, { taskId:'t1' })).ok, false)
})

test('reorder opens editable current offer and keeps only reusable fields', () => {
  const fs = require('node:fs')
  const vm = require('node:vm')
  let page
  let toast = ''
  vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/pages/Rewards/index.js'), 'utf8'), {
    Page(config) { page = config },
    require(name) { return name.endsWith('/menuPhotography') ? { getMenuPhoto: () => null } : {} },
    wx: { showToast({title}) { toast = title } },
  })
  page.setData = patch => Object.assign(page.data, patch)
  page.data.rewards = [{ key:'tea', name:'新品茶', points:80, category:'drink' }]
  page.data.deliveryWindows = ['本周']
  page.data.lastOrder = { rewardKey:'tea', points:1, preferences:{ store:'茶馆', notes:'旧备注', deliveryWindow:'昨天' } }
  page.reuseOrder({ currentTarget:{ dataset:{last:true} } })
  assert.equal(page.data.orderPreferences.store,'茶馆')
  assert.notEqual(page.data.orderPreferences.notes,'旧备注')
  assert.equal(page.data.orderPreferences.deliveryWindow,'本周')
  assert.equal(page.data.orderingReward.points,80)
  page.closeOrderForm()
  page.data.rewards = []
  page.reuseOrder({ currentTarget:{ dataset:{last:true} } })
  assert.match(toast,/重新选择/)
  assert.equal(page.data.orderingReward,null)
})

test('order read receipts only mark the observed status for the authenticated reader', async () => {
  const h = harness()
  assert.equal((await h.call('markRewardOrderRead','outside')).ok,false)
  assert.ok((await h.call('markRewardOrderRead', duck, { status:'pending', role:'me' })).ok)
  assert.ok((await h.call('acceptRewardOrder', owner)).ok)
  assert.equal((await h.call('markRewardOrderRead', duck, { status:'pending' })).error.code,'STALE_STATUS')
  const detail = (await h.call('getRewardOrderDetail', owner)).data
  assert.equal(detail.order.status,'accepted')
  assert.deepEqual(Array.from(detail.readReceipts, r => [r.role,r.status]),[['ta','pending']])
  const failure = harness({}, {failAt:'ReadReceipts'})
  assert.equal((await failure.call('markRewardOrderRead')).ok,false)
  assert.ok((await failure.call('getRewardOrderDetail')).ok)
})
