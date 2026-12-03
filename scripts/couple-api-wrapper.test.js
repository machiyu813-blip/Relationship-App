const assert = require('node:assert/strict')
const test = require('node:test')

const api = require('../miniprogram/services/coupleApi')

test('exports business-named frontend API methods', () => {
  for (const name of [
    'callCoupleApi',
    'getTodayHub',
    'createTask',
    'repairTaskAssignment',
    'submitTask',
    'confirmTask',
    'cancelTask',
    'createBonusEntry',
    'listRewards',
    'createRewardOrder',
    'acceptRewardOrder',
    'completeRewardOrder',
    'cancelRewardOrder',
    'getPointHistory',
    'getCoupleProfile',
  ]) {
    assert.equal(typeof api[name], 'function', `${name} should be a function`)
  }
})

test('callCoupleApi forwards action and payload to wx.cloud.callFunction', async () => {
  const calls = []
  global.wx = {
    cloud: {
      callFunction(input) {
        calls.push(input)
        return Promise.resolve({ result: { ok: true, input } })
      },
    },
  }

  const result = await api.callCoupleApi('getTodayHub', { compact: true })

  assert.equal(result.ok, true)
  assert.deepEqual(calls, [{
    name: 'coupleApiV2',
    data: { action: 'getTodayHub', payload: { compact: true } },
  }])

  delete global.wx
})
