const assert = require('node:assert/strict')
const test = require('node:test')

const cloudFunction = require('../cloudfunctions/coupleApi/index')

test('getCoupleProfile returns public profile data without secret fields', async () => {
  const result = await cloudFunction.main({ action: 'getCoupleProfile', payload: {} }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, true)
  assert.equal(result.data.partners.length, 2)
  assert.deepEqual(result.data.partners.map((partner) => partner.name), ['小马', '鸭鸭'])
  assert.equal(result.data.rewardCategories.some((category) => category.name === '经期'), true)
  assert.ok(result.data.duckAvoidList.confirmedAvoids.includes('鸭脖'))
  assert.equal(Object.prototype.hasOwnProperty.call(result.data.partners[0], 'openId'), false)
})

test('unknown action returns a structured error', async () => {
  const result = await cloudFunction.main({ action: 'notReal', payload: {} }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'UNKNOWN_ACTION')
})

test('getCurrentPartner returns private gate state for unbound OpenID', async () => {
  const result = await cloudFunction.main({ action: 'getCurrentPartner', payload: {} }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, true)
  assert.equal(result.data.bound, false)
  assert.equal(result.data.openId, 'unknown-openid')
  assert.equal(result.data.partner, null)
})

test('getCurrentPartner recognizes the duck OpenID with defensive trimming', async () => {
  const result = await cloudFunction.main({ action: 'getCurrentPartner', payload: {} }, { OPENID: ' ouvIM3UqkcRwxfqzo6GQ0a-TIkrQ ' })

  assert.equal(result.ok, true)
  assert.equal(result.data.bound, true)
  assert.equal(result.data.partner.role, 'ta')
  assert.equal(result.data.partner.name, '鸭鸭')
})

test('getCurrentPartner can recover from a visually ambiguous copied duck OpenID by unique tail', async () => {
  const result = await cloudFunction.main({ action: 'getCurrentPartner', payload: {} }, { OPENID: 'ambiguous-prefix-0a-TIkrQ' })

  assert.equal(result.ok, true)
  assert.equal(result.data.bound, true)
  assert.equal(result.data.partner.role, 'ta')
})

test('listRewards exposes categories and rewards for the reward browser', async () => {
  const result = await cloudFunction.main({ action: 'listRewards', payload: {} }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, true)
  assert.ok(result.data.categories.some((category) => category.name === '偏爱'))
  assert.ok(result.data.rewards.some((reward) => reward.name === '蒜蓉小龙虾' && reward.tags.includes('鸭鸭爱吃')))
  assert.ok(result.data.rewards.some((reward) => reward.name === '红糖姜茶' && reward.orderKind === 'care'))
  assert.ok(result.data.duckAvoidList.confirmedAvoids.includes('香菜'))
  assert.equal(result.data.rewards.some((reward) => reward.name === '鸭脖'), false)
})

test('createTask rejects missing performerRole and title', async () => {
  const result = await cloudFunction.main({ action: 'createTask', payload: { points: 10 } }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'VALIDATION_ERROR')
})

test('createBonusEntry rejects non-positive points', async () => {
  const result = await cloudFunction.main({ action: 'createBonusEntry', payload: { toRole: 'ta', points: 0, reason: 'test' } }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'VALIDATION_ERROR')
})

test('createRewardOrder rejects missing reward key', async () => {
  const result = await cloudFunction.main({ action: 'createRewardOrder', payload: {} }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'VALIDATION_ERROR')
})

test('care reward order draft does not reserve or spend points', () => {
  const draft = cloudFunction._private.buildRewardOrderDraft({
    rewardKey: 'period-brown-sugar-ginger-tea',
    preferences: { notes: '今天想喝热的' },
  }, { role: 'ta' }, 'duck-openid')

  assert.equal(draft.ok, true)
  assert.equal(draft.data.orderKind, 'care')
  assert.equal(draft.data.points, 0)
  assert.equal(draft.data.shouldReservePoints, false)
  assert.equal(draft.data.fulfillerRole, 'me')
})

test('reward order draft requires enough available points for point-spending rewards', () => {
  const draft = cloudFunction._private.buildRewardOrderDraft({
    rewardKey: 'dessert-egg-tart',
  }, { role: 'ta' }, 'duck-openid', { availablePoints: 10 })

  assert.equal(draft.ok, false)
  assert.equal(draft.error.code, 'INSUFFICIENT_POINTS')
  assert.match(draft.error.message, /积分还差一点点/)
})

test('today hub fallback still shows default point accounts when database reads fail', () => {
  const fallback = cloudFunction._private.buildTodayHubFallback({ role: 'me', name: '小马' }, 'owner-openid')

  assert.equal(fallback.ok, true)
  assert.equal(fallback.data.bound, true)
  assert.deepEqual(fallback.data.points.map((account) => account.name), ['小马', '鸭鸭'])
  assert.deepEqual(fallback.data.tasks, [])
  assert.deepEqual(fallback.data.orders, [])
  assert.deepEqual(fallback.data.reminders, [])
})
