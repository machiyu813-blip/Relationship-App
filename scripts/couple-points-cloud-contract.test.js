const assert = require('node:assert/strict')
const test = require('node:test')

const cloudFunction = require('../cloudfunctions/coupleApi/index')

test('getCoupleProfile returns public profile data without secret fields', async () => {
  const result = await cloudFunction.main({ action: 'getCoupleProfile', payload: {} }, { OPENID: 'EXAMPLE_OPENID_TA' })

  assert.equal(result.ok, true)
  assert.equal(result.data.partners.length, 2)
  assert.deepEqual(result.data.partners.map((partner) => partner.name), ['小马', '鸭鸭'])
  assert.equal(result.data.rewardCategories.some((category) => category.name === '经期'), true)
  assert.ok(result.data.duckAvoidList.confirmedAvoids.includes('鸭脖'))
  assert.equal(Object.prototype.hasOwnProperty.call(result.data.partners[0], 'openId'), false)
})

test('unknown action returns a structured error', async () => {
  const result = await cloudFunction.main({ action: 'notReal', payload: {} }, { OPENID: 'EXAMPLE_OPENID_TA' })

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
  const result = await cloudFunction.main({ action: 'getCurrentPartner', payload: {} }, { OPENID: ' EXAMPLE_OPENID_TA ' })

  assert.equal(result.ok, true)
  assert.equal(result.data.bound, true)
  assert.equal(result.data.partner.role, 'ta')
  assert.equal(result.data.partner.name, '鸭鸭')
})

test('getCurrentPartner rejects an unknown OpenID even when its suffix matches a partner', async () => {
  const result = await cloudFunction.main({ action: 'getCurrentPartner', payload: {} }, { OPENID: 'ambiguous-prefix-0a-TIkrQ' })

  assert.equal(result.ok, true)
  assert.equal(result.data.bound, false)
  assert.equal(result.data.partner, null)
})

test('private reads require a bound partner and expose unavailable databases', async () => {
  for (const action of ['listRewards', 'getPointHistory', 'getTodayHub']) {
    assert.equal((await cloudFunction.main({ action }, { OPENID: 'unknown' })).error.code, 'UNBOUND_PARTNER')
    assert.equal((await cloudFunction.main({ action }, { OPENID: 'EXAMPLE_OPENID_TA' })).error.code, 'DATABASE_UNAVAILABLE')
  }
  assert.equal((await cloudFunction.main({ action: 'getCoupleProfile' }, {})).error.code, 'UNBOUND_PARTNER')
})

test('createTask rejects missing performerRole and title', async () => {
  const result = await cloudFunction.main({ action: 'createTask', payload: { points: 10 } }, { OPENID: 'EXAMPLE_OPENID_TA' })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'VALIDATION_ERROR')
})

test('createBonusEntry rejects non-positive points', async () => {
  const result = await cloudFunction.main({ action: 'createBonusEntry', payload: { toRole: 'ta', points: 0, reason: 'test' } }, { OPENID: 'EXAMPLE_OPENID_TA' })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'VALIDATION_ERROR')
})

test('createBonusEntry rejects an unbound sender before attempting a point write', async () => {
  const result = await cloudFunction.main({
    action: 'createBonusEntry',
    payload: { toRole: 'ta', points: 20, reason: 'Thank you' },
  }, { OPENID: 'unknown-openid' })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'UNBOUND_PARTNER')
})

test('task transition rules restrict submit and confirm to the assigned partner', () => {
  const task = {
    status: 'open',
    performerRole: 'ta',
    confirmerRole: 'me',
  }

  assert.equal(cloudFunction._private.getTaskTransitionError(task, { role: 'ta' }, 'submit'), '')
  assert.equal(cloudFunction._private.getTaskTransitionError(task, { role: 'me' }, 'submit'), 'TASK_NOT_ASSIGNED_TO_YOU')
  assert.equal(cloudFunction._private.getTaskTransitionError(task, { role: 'ta' }, 'confirm'), 'TASK_NOT_READY_TO_CONFIRM')
  assert.equal(cloudFunction._private.getTaskTransitionError({ ...task, status: 'submitted' }, { role: 'me' }, 'confirm'), '')
  assert.equal(cloudFunction._private.getTaskTransitionError({ ...task, status: 'confirmed' }, { role: 'me' }, 'confirm'), 'TASK_ALREADY_CONFIRMED')
})

test('修正未确认任务会重置待完成状态并重建确认者', () => {
  const repaired = cloudFunction._private.buildTaskAssignmentRepair({
    status: 'submitted',
    performerRole: 'ta',
    confirmerRole: 'me',
  }, 'me')

  assert.deepEqual(repaired, {
    performerRole: 'me',
    confirmerRole: 'ta',
    status: 'open',
    submittedAt: null,
  })
})

test('bonus write errors are returned as structured cloud results', () => {
  const result = cloudFunction._private.bonusWriteError({ errMsg: 'collection.add:fail collection not exists' })

  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'BONUS_WRITE_FAILED')
  assert.match(result.error.message, /collection not exists/)
})

test('createRewardOrder rejects missing reward key', async () => {
  const result = await cloudFunction.main({ action: 'createRewardOrder', payload: {} }, { OPENID: 'EXAMPLE_OPENID_TA' })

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
