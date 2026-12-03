const assert = require('node:assert/strict')
const test = require('node:test')
const { harness, duck, owner, now } = require('./order-test-harness')

test('only the requester can withdraw an active order before the 30 minute boundary', async () => {
  for (const [openId, age, status, allowed] of [
    [owner, 60000, 'pending', false], [duck, 1799999, 'accepted', true],
    [duck, 1800000, 'pending', false], [duck, 1800001, 'pending', false],
    [duck, 60000, 'completed', false], [duck, 60000, 'canceled', false],
    ['unknown', 60000, 'pending', false],
  ]) {
    const h = harness({ status, createdAt: new Date(now - age) })
    const result = await h.call('cancelRewardOrder', openId)
    assert.equal(result.ok, allowed, `${openId}/${age}/${status}`)
    assert.equal(h.state().PointAccounts.account.availablePoints, allowed ? 200 : 80)
  }
})

test('only 小马 can accept pending orders or complete accepted orders', async () => {
  for (const [action, status, openId, allowed] of [
    ['acceptRewardOrder', 'pending', duck, false], ['acceptRewardOrder', 'pending', owner, true],
    ['acceptRewardOrder', 'accepted', owner, false], ['acceptRewardOrder', 'canceled', owner, false],
    ['completeRewardOrder', 'pending', owner, false], ['completeRewardOrder', 'accepted', duck, false],
    ['completeRewardOrder', 'accepted', owner, true], ['completeRewardOrder', 'completed', owner, false],
  ]) {
    const h = harness({ status })
    const result = await h.call(action, openId)
    assert.equal(result.ok, allowed, `${action}/${status}/${openId}`)
    assert.equal(h.state().PointAccounts.account.reservedPoints, allowed && action === 'completeRewardOrder' ? 0 : 120)
  }
})

test('unable to arrange requires 小马, an expired window, active state and a nonblank reason', async () => {
  for (const [openId, age, reason, allowed] of [
    [owner, 1800000, '今天来不及配送', true], [owner, 1799999, '忙', false],
    [duck, 1800001, '忙', false], [owner, 1800001, '  ', false],
  ]) {
    const h = harness({ createdAt: new Date(now - age) })
    const result = await h.call('unableToArrangeRewardOrder', openId, { reason })
    assert.equal(result.ok, allowed)
    assert.equal(h.state().PointAccounts.account.availablePoints, allowed ? 200 : 80)
    if (allowed) {
      assert.equal(h.state().RewardOrders.order.closeReason, reason)
      assert.equal(h.state().RewardOrders.order.status, 'unable')
    }
  }
})

test('concurrent withdrawals refund points and write history exactly once', async () => {
  const h = harness()
  const results = await Promise.all([h.call('cancelRewardOrder'), h.call('cancelRewardOrder')])
  assert.equal(results.filter(result => result.ok).length, 1)
  assert.equal(h.state().PointAccounts.account.availablePoints, 200)
  assert.equal(h.state().PointAccounts.account.reservedPoints, 0)
  assert.equal(Object.keys(h.state().PointHistory).length, 1)
})

test('completion racing withdrawal settles an accepted order only once', async () => {
  const h = harness({ status: 'accepted' })
  const results = await Promise.all([h.call('completeRewardOrder', owner), h.call('cancelRewardOrder')])
  assert.equal(results.filter(result => result.ok).length, 1)
  const state = h.state()
  assert.equal(state.PointAccounts.account.reservedPoints, 0)
  assert.equal(state.PointAccounts.account.availablePoints, state.RewardOrders.order.status === 'completed' ? 80 : 200)
  assert.equal(Object.keys(state.PointHistory).length, 1)
})

test('failed point/history writes leave the order and its reserved points unchanged', async () => {
  for (const failAt of ['PointAccounts', 'PointHistory']) {
    const h = harness({}, { failAt })
    const result = await h.call('cancelRewardOrder')
    assert.equal(result.ok, false)
    assert.equal(h.state().RewardOrders.order.status, 'pending')
    assert.equal(h.state().PointAccounts.account.availablePoints, 80)
    assert.equal(h.state().PointAccounts.account.reservedPoints, 120)
    assert.equal(Object.keys(h.state().PointHistory).length, 0)
  }
})

test('care orders close without changing points or creating point history', async () => {
  for (const action of ['cancelRewardOrder', 'unableToArrangeRewardOrder', 'completeRewardOrder']) {
    const h = harness({ orderKind: 'care', points: 0, status: action === 'completeRewardOrder' ? 'accepted' : 'pending',
      createdAt: new Date(now - (action === 'unableToArrangeRewardOrder' ? 1800000 : 60000)) })
    assert.equal((await h.call(action, action === 'cancelRewardOrder' ? duck : owner, { reason: '今天不方便' })).ok, true)
    assert.equal(h.state().PointAccounts.account.availablePoints, 80)
    assert.equal(h.state().PointAccounts.account.reservedPoints, 120)
    assert.equal(Object.keys(h.state().PointHistory).length, 0)
  }
})

test('order detail returns saved notes to either partner and rejects unbound readers', async () => {
  const h = harness()
  for (const openId of [owner, duck]) {
    const result = await h.call('getRewardOrderDetail', openId)
    assert.equal(result.ok, true)
    assert.equal(result.data.order.preferences.notes, '海底捞的蒜蓉牛肉饭，微辣，6点送到')
    assert.equal(result.data.serverNow, now)
  }
  assert.equal((await h.call('getRewardOrderDetail', 'unknown')).ok, false)
  assert.equal((await h.call('getRewardOrderDetail', 'unknown-0a-TIkrQ')).ok, false)
})

test('failed reservation cannot leave an unfunded order that refunds another order points', async () => {
  const options = { failAt: 'PointAccounts' }
  const h = harness({}, options)
  const result = await h.call('createRewardOrder', duck, { rewardKey: 'dessert-egg-tart' }).catch(() => ({ ok: false }))
  assert.equal(result.ok, false)
  assert.equal(Object.keys(h.state().RewardOrders).length, 1)
  assert.equal(h.state().PointAccounts.account.availablePoints, 80)
  assert.equal(h.state().PointAccounts.account.reservedPoints, 120)
  assert.equal(Object.keys(h.state().PointHistory).length, 0)
})

test('concurrent new orders reserve only points that are still available', async () => {
  const h = harness()
  const results = await Promise.all([
    h.call('createRewardOrder', duck, { rewardKey: 'dessert-egg-tart' }),
    h.call('createRewardOrder', duck, { rewardKey: 'dessert-egg-tart' }),
  ])
  assert.equal(results.filter(result => result.ok).length, 1)
  assert.equal(h.state().PointAccounts.account.availablePoints, 20)
  assert.equal(h.state().PointAccounts.account.reservedPoints, 180)
  assert.equal(Object.keys(h.state().RewardOrders).length, 2)
  assert.equal(Object.keys(h.state().PointHistory).length, 1)
})
