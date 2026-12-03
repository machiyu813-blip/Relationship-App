const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
function service(wx) {
  const module = { exports: {} }
  vm.runInNewContext(fs.readFileSync('miniprogram/services/notifications.js', 'utf8'), {
    module, wx, require: () => ({ newRequestId: () => 'consent-1' }), Error,
  })
  return module.exports
}
test('subscription request starts synchronously in the gesture and records rejection truthfully', async () => {
  const calls = []
  const api = service({ requestSubscribeMessage: (o) => { calls.push('prompt'); o.success({ t: 'reject' }) },
    cloud: { callFunction: async (p) => { calls.push(p.data.payload.result); return { result: { ok: true, data: {} } } } } })
  const promise = api.subscribeToOrders('status', { enabled: true, templates: { status: { templateId: 't' } } })
  assert.equal(calls[0], 'prompt')
  assert.equal(await promise, 'reject')
  assert.deepEqual(calls, ['prompt', 'reject'])
})
test('unconfigured notifications do not show an authorization prompt', async () => {
  const api = service({ requestSubscribeMessage: () => assert.fail('unconfigured prompt') })
  assert.equal(await api.subscribeToOrders('created', { enabled: false }), 'unconfigured')
})
