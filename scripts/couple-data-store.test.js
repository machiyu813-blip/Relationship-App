const assert = require('node:assert/strict')
const test = require('node:test')

const { createCoupleDataStore } = require('../miniprogram/services/coupleDataStore')

test('couple data store returns cached hub data before its refresh window expires', async () => {
  let calls = 0
  const store = createCoupleDataStore({
    getTodayHub: async () => ({ ok: true, data: { version: ++calls } }),
    getCoupleProfile: async () => ({ ok: true, data: {} }),
    getPointHistory: async () => ({ ok: true, data: { history: [] } }),
  }, { refreshWindowMs: 30000 })

  const first = await store.getTodayHub()
  const second = await store.getTodayHub()

  assert.equal(first.data.version, 1)
  assert.equal(second.data.version, 1)
  assert.equal(calls, 1)
})

test('couple data store invalidation fetches fresh hub data after a point-changing action', async () => {
  let calls = 0
  const store = createCoupleDataStore({
    getTodayHub: async () => ({ ok: true, data: { version: ++calls } }),
    getCoupleProfile: async () => ({ ok: true, data: {} }),
    getPointHistory: async () => ({ ok: true, data: { history: [] } }),
  })

  await store.getTodayHub()
  store.invalidate(['todayHub'])
  const refreshed = await store.getTodayHub()

  assert.equal(refreshed.data.version, 2)
})

test('failed results are not cached as empty successful data', async () => {
  let calls = 0
  const store = createCoupleDataStore({ getTodayHub: async () => ++calls === 1
    ? { ok: false, error: { code: 'DATABASE_UNAVAILABLE' } }
    : { ok: true, data: { version: 2 } } })
  assert.equal((await store.getTodayHub()).ok, false)
  assert.equal((await store.getTodayHub()).data.version, 2)
})

test('identity change cannot receive previous person pending or cached result', async () => {
  let identity = 'me'
  let resolveFirst
  let calls = 0
  const store = createCoupleDataStore({ getTodayHub: () => ++calls === 1
    ? new Promise((resolve) => { resolveFirst = resolve })
    : Promise.resolve({ ok: true, data: { role: 'ta' } }) }, { identity: () => identity })
  const first = store.getTodayHub()
  identity = 'ta'
  assert.equal((await store.getTodayHub()).data.role, 'ta')
  resolveFirst({ ok: true, data: { role: 'me' } })
  await first
  assert.equal(store.peek('todayHub').data.role, 'ta')
})

test('invalidation detaches a pre-write request without letting it cache or clear the replacement', async () => {
  const requests = []
  const store = createCoupleDataStore({ getTodayHub: () => new Promise(resolve => requests.push(resolve)) })
  const beforeWrite = store.getTodayHub({ force: true })
  store.invalidate(['todayHub'])
  const afterWrite = store.getTodayHub({ force: true })
  assert.equal(requests.length, 2, 'returning home must start a request after the write')
  requests[0]({ ok: true, data: { version: 'before-write' } })
  await beforeWrite
  assert.equal(store.peek('todayHub'), null, 'the detached request cannot refill an invalidated cache')
  const otherTab = store.getTodayHub()
  assert.equal(requests.length, 2, 'the old completion must not remove the new pending request')
  requests[1]({ ok: true, data: { version: 'after-write' } })
  assert.equal((await afterWrite).data.version, 'after-write')
  assert.equal((await otherTab).data.version, 'after-write')
  assert.equal(store.peek('todayHub').data.version, 'after-write')
})

test('a pre-write response arriving last cannot replace the newer cached snapshot', async () => {
  const requests = []
  const store = createCoupleDataStore({ getTodayHub: () => new Promise(resolve => requests.push(resolve)) })
  const old = store.getTodayHub()
  store.invalidate(['todayHub'])
  const fresh = store.getTodayHub({ force: true })
  assert.equal(requests.length, 2)
  requests[1]({ ok: true, data: { version: 2 } })
  await fresh
  requests[0]({ ok: true, data: { version: 1 } })
  await old
  assert.equal((await store.getTodayHub()).data.version, 2)
  assert.equal(requests.length, 2)
})

test('point history prefix invalidation covers cached limits and pending-only limits', async () => {
  const requests = []
  const store = createCoupleDataStore({ getPointHistory: ({ limit }) => new Promise(resolve => requests.push({ limit, resolve })) })
  const initial = store.getPointHistory({ limit: 5 })
  requests[0].resolve({ ok: true, data: { version: 'cached-five' } })
  await initial
  const oldTwenty = store.getPointHistory({ limit: 20 })
  store.invalidate(['pointHistory'])
  assert.equal(store.peek('pointHistory:5'), null)
  const freshFive = store.getPointHistory({ limit: 5 })
  const freshTwenty = store.getPointHistory({ limit: 20 })
  assert.deepEqual(requests.map(item => item.limit), [5, 20, 5, 20])
  requests[1].resolve({ ok: true, data: { version: 'old-twenty' } })
  await oldTwenty
  assert.equal(store.peek('pointHistory:20'), null)
  const anotherTwenty = store.getPointHistory({ limit: 20 })
  assert.equal(requests.length, 4)
  requests[2].resolve({ ok: true, data: { version: 'fresh-five' } })
  requests[3].resolve({ ok: true, data: { version: 'fresh-twenty' } })
  assert.equal((await freshFive).data.version, 'fresh-five')
  assert.equal((await freshTwenty).data.version, 'fresh-twenty')
  assert.equal((await anotherTwenty).data.version, 'fresh-twenty')
})
