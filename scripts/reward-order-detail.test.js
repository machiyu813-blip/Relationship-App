const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const { createRequire } = require('node:module')

const now = Date.parse('2026-09-28T10:00:00Z')
const order = { _id: 'order', rewardName: '牛肉饭', status: 'pending', points: 120, requesterRole: 'ta',
  createdAt: new Date(now - 60000).toISOString(), preferences: {
    store: '海底捞', itemDetail: '蒜蓉牛肉饭', taste: '微辣', size: '', notes: '6点送到', sweetness: '  ', deliveryWindow: '18:00',
  } }

function pageHarness(role = 'ta', savedOrder = order, actionResult = { ok: true }, overrides = {}) {
  const file = path.resolve(__dirname, '../miniprogram/pages/Rewards/index.js')
  const localRequire = createRequire(file)
  let definition
  let clock = now
  let timer
  const toasts = []
  const calls = []
  const api = {
    async getRewardOrderDetail(payload) { calls.push(['detail', payload]); return { ok: true, data: { order: savedOrder, serverNow: clock, currentPartner: { role } } } },
    async cancelRewardOrder(payload) { calls.push(['cancel', payload]); return actionResult },
    async completeRewardOrder(payload) { calls.push(['complete', payload]); return actionResult },
    async acceptRewardOrder(payload) { calls.push(['accept', payload]); return actionResult },
    async unableToArrangeRewardOrder(payload) { calls.push(['unable', payload]); return actionResult },
    ...overrides,
  }
  class Clock extends Date { static now() { return clock } }
  const sandbox = { Page: value => { definition = value }, Date: Clock,
    getApp: () => ({ globalData: { currentPartner: { role } } }),
    wx: { showToast: value => toasts.push(value), showModal: async () => ({ confirm: true }) },
    setInterval: callback => { timer = callback; return 1 }, clearInterval: () => { timer = null },
    require: name => name === '../../services/coupleApi' ? api : localRequire(name),
  }
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file })
  const page = { ...definition, data: structuredClone(definition.data), setData(value) { Object.assign(this.data, value) } }
  page.data.currentPartner = { role }
  page.data.pendingOrders = [savedOrder]
  page.loadRewards = async () => {}
  return { page, calls, toasts, api, tick: value => { clock = value; if (timer) timer() }, hasTimer: () => Boolean(timer) }
}

test('opening the pending card fetches saved detail and displays only filled preferences', async () => {
  const h = pageHarness('me')
  assert.equal(typeof h.page.openOrderDetail, 'function')
  await h.page.openOrderDetail({ currentTarget: { dataset: { id: 'order' } } })
  const detail = h.page.data.orderDetail
  assert.equal(detail.rewardName, '牛肉饭')
  assert.ok(detail.createdAtText.includes('2026'))
  assert.deepEqual(Array.from(detail.preferenceRows, row => [row.label, row.value]), [
    ['店铺', '海底捞'], ['具体想要什么', '蒜蓉牛肉饭'], ['口味', '微辣'], ['希望送到的时间', '18:00'], ['备注', '6点送到'],
  ])
  assert.equal(detail.canAccept, true)
  assert.equal(detail.canCancel, false)
  h.page.closeOrderDetail()
  assert.equal(h.hasTimer(), false)
})

test('duck withdrawal countdown expires while the panel is open', async () => {
  const h = pageHarness()
  assert.equal(typeof h.page.openOrderDetail, 'function')
  await h.page.openOrderDetail({ currentTarget: { dataset: { id: 'order' } } })
  assert.equal(h.page.data.orderDetail.canCancel, true)
  assert.equal(h.page.data.orderDetail.canAccept, false)
  assert.ok(h.page.data.orderDetail.withdrawalText.includes('29:00'))
  h.tick(now + 29 * 60000)
  assert.equal(h.page.data.orderDetail.canCancel, false)
  assert.equal(h.page.data.orderDetail.withdrawalText, '已经过撤销时间')
  h.page.onHide()
  assert.equal(h.hasTimer(), false)
})

test('expired orders expose unable-to-arrange only to 小马', async () => {
  for (const role of ['me', 'ta']) {
    const h = pageHarness(role, { ...order, status: 'accepted', createdAt: new Date(now - 1800000).toISOString() })
    assert.equal(typeof h.page.openOrderDetail, 'function')
    await h.page.openOrderDetail({ currentTarget: { dataset: { id: 'order' } } })
    assert.equal(h.page.data.orderDetail.canUnable, role === 'me')
    assert.equal(h.page.data.orderDetail.canComplete, role === 'me')
    assert.equal(h.page.data.orderDetail.canCancel, false)
  }
})

test('cloud rejection never shows a success toast or closes the detail', async () => {
  const h = pageHarness('me', order, { ok: false, error: { message: '已经过撤销时间' } })
  await h.page.acceptOrder({ currentTarget: { dataset: { id: 'order' } } })
  assert.equal(h.toasts.some(toast => toast.icon === 'success'), false)
  assert.equal(h.toasts[0].title, '已经过撤销时间')
})

test('unable-to-arrange refuses a blank reason before sending and suppresses duplicate clicks', async () => {
  const h = pageHarness('me')
  assert.equal(typeof h.page.unableOrder, 'function')
  h.page.data.orderDetail = { ...order, canUnable: true }
  h.page.data.unableReason = '   '
  await h.page.unableOrder()
  assert.equal(h.calls.length, 0)
  h.page.data.unableReason = '今天配送来不及了'
  await Promise.all([h.page.unableOrder(), h.page.unableOrder()])
  assert.equal(h.calls.filter(([action]) => action === 'unable').length, 1)
})

test('a detail request finishing after the page hides cannot restart its timer', async () => {
  let finish
  const h = pageHarness('ta', order, { ok: true }, { getRewardOrderDetail: () => new Promise(resolve => { finish = resolve }) })
  const loading = h.page.openOrderDetail({ currentTarget: { dataset: { id: 'order' } } })
  h.page.onHide()
  finish({ ok: true, data: { order, serverNow: now } })
  await loading
  assert.equal(h.hasTimer(), false)
})
