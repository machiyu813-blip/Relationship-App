const test = require('node:test')
const assert = require('node:assert/strict')
const { handleRoom } = require('../cloudfunctions/coupleWorld/room')
const { handle } = require('../cloudfunctions/coupleWorld')
const partners = require('../cloudfunctions/coupleWorld/partners.json')

function harness() {
  let rows = {}, chain = Promise.resolve(), nextRequest = 0, failCollection
  function store(state) {
    return {
      collection(collection) {
        const filters = [], sorts = []
        let count = Infinity
        return {
          where(filter) { filters.push(filter); return this },
          orderBy(field, direction) { sorts.push([field, direction]); return this },
          limit(value) { count = value; return this },
          async get() {
            const matches = Object.entries(state)
              .filter(([key]) => key.startsWith(collection + '/'))
              .map(([key, row]) => ({ ...structuredClone(row), _id: key.slice(collection.length + 1) }))
              .filter(row => filters.every(filter => Object.entries(filter).every(([key, value]) =>
                typeof value === 'function' ? value(row[key]) : row[key] === value)))
              .sort((a, b) => {
                for (const [field, direction] of sorts) {
                  if (a[field] !== b[field]) return (a[field] > b[field] ? 1 : -1) * (direction === 'desc' ? -1 : 1)
                }
                return 0
              })
            return { data: matches.slice(0, count) }
          },
          doc(id) {
            return {
              async get() {
                if (!state[collection + '/' + id]) throw new Error('document does not exist')
                return { data: structuredClone(state[collection + '/' + id]) }
              },
              async set({ data }) {
                if (collection === failCollection) throw new Error('simulated database write failure')
                state[collection + '/' + id] = structuredClone(data)
              },
            }
          },
        }
      },
    }
  }
  const db = {
    command: { lt: n => value => value < n },
    collection(name) { return store(rows).collection(name) },
    runTransaction(callback) {
      const transaction = chain.then(async () => {
        const copy = structuredClone(rows)
        const result = await callback(store(copy))
        rows = copy
        return result
      })
      chain = transaction.catch(() => {})
      return transaction
    },
  }
  return {
    get rows() { return rows },
    fail(collection) { failCollection = collection },
    entry(role, action, payload = {}) {
      return handle({
        getWXContext: () => ({ OPENID: partners.find(partner => partner.role === role)?.openId || 'unbound-visitor' }),
        database: () => db,
      }, { action, role: payload.role, payload: { requestId: 'entry-' + ++nextRequest, ...payload } })
    },
    call(role, action, payload = {}, now = 1000) {
      return handleRoom({ db, role, action, payload: { requestId: 'request-' + ++nextRequest, ...payload }, now })
    },
    hide(role = 'me', payload = {}, now = 1000) {
      return this.call(role, 'hideSurprise', { locationId: 'entry-shelf', hint: '找找最上面', text: '今天也很喜欢你', ...payload }, now)
    },
    list(role = 'ta', tab = 'inbox', payload = {}) {
      return this.call(role, 'getRoomSurprises', { tab, ...payload })
    },
  }
}

test('the real cloud entry rejects every room action before database access for an unbound caller', async () => {
  const cloud = {
    getWXContext: () => ({ OPENID: 'not-a-partner' }),
    database() { assert.fail('unbound caller must be rejected before database access') },
  }
  for (const action of ['getRoomSurprises', 'hideSurprise', 'discoverSurprise']) {
    const result = await handle(cloud, { action, role: 'me', payload: { role: 'me', authorRole: 'me' } })
    assert.deepEqual(result, { ok: false, error: { code: 'UNAUTHORIZED', message: 'UNAUTHORIZED' } })
  }
})

test('the real cloud entry routes room reads and mutations using the bound identity instead of payload roles', async () => {
  const h = harness()
  const created = await h.entry('me', 'hideSurprise', {
    role: 'ta', authorRole: 'ta', recipientRole: 'me', locationId: 'window-chair', hint: '坐下来看看', text: '真实入口的私密纸条',
  })
  assert.equal(created.ok, true)
  assert.equal(created.data.authorRole, 'me')
  const inbox = await h.entry('ta', 'getRoomSurprises', { tab: 'inbox', role: 'me' })
  assert.equal(inbox.ok, true)
  assert.equal(inbox.data.items[0].id, created.data.id)
  assert.equal(Object.hasOwn(inbox.data.items[0], 'text'), false)
  const payload = { id: created.data.id, locationId: 'window-chair' }
  assert.equal((await h.entry('me', 'discoverSurprise', { ...payload, role: 'ta' })).error.code, 'FORBIDDEN')
  const found = await h.entry('ta', 'discoverSurprise', payload)
  assert.equal(found.ok, true)
  assert.equal(found.data.text, '真实入口的私密纸条')
  assert.equal((await h.entry('ta', 'getRoomSurprises', { tab: 'found' })).data.items.length, 1)
})

test('room dispatch rejects untrusted roles and leaves unrelated actions to the existing router', async () => {
  const h = harness()
  for (const role of ['other', '', null, undefined]) {
    await assert.rejects(h.call(role, 'getRoomSurprises', { tab: 'inbox' }), { code: 'UNAUTHORIZED' })
    await assert.rejects(h.call(role, 'hideSurprise', { locationId: 'entry-shelf', hint: '提示', text: '正文' }), { code: 'UNAUTHORIZED' })
  }
  assert.equal(await h.call('me', 'petCat'), undefined)
  assert.deepEqual(h.rows, {})
})

test('recipient sees hints but no hidden text while the author can read the original', async () => {
  const h = harness()
  const own = await h.hide('me', { text: '只属于我们的秘密', recipientRole: 'me', authorRole: 'ta' })
  assert.equal(own.authorRole, 'me')
  assert.equal(own.recipientRole, 'ta')
  assert.equal(own.text, '只属于我们的秘密')
  const inbox = await h.list()
  assert.equal(inbox.items.length, 1)
  assert.equal(inbox.items[0].id, own.id)
  assert.equal(inbox.items[0].locationId, 'entry-shelf')
  assert.equal(inbox.items[0].hint, '找找最上面')
  assert.equal(inbox.items[0].canRead, false)
  assert.equal(Object.hasOwn(inbox.items[0], 'text'), false)
  assert.ok(!JSON.stringify(inbox).includes('只属于我们的秘密'))
  assert.equal((await h.list('me', 'mine')).items[0].text, own.text)
  assert.deepEqual((await h.list('me', 'inbox')).items, [])
  assert.deepEqual((await h.list('ta', 'mine')).items, [])
  assert.equal(Object.keys(h.rows).some(key => key.startsWith('WorldActivities/')), false)
})

test('only the recipient at the correct location discovers a note and keeps it permanently readable', async () => {
  const h = harness()
  const note = await h.hide()
  await assert.rejects(h.call('me', 'discoverSurprise', { id: note.id, locationId: 'entry-shelf' }), { code: 'FORBIDDEN' })
  await assert.rejects(h.call('ta', 'discoverSurprise', { id: note.id, locationId: 'window-desk' }), { code: 'FORBIDDEN' })
  assert.equal((await h.list()).items[0].canRead, false)
  const found = await h.call('ta', 'discoverSurprise', { id: note.id, locationId: 'entry-shelf' }, 2000)
  assert.equal(found.status, 'found')
  assert.equal(found.text, '今天也很喜欢你')
  assert.equal(found.discoveredAt, 2000)
  assert.equal((await h.list()).items.length, 0)
  const history = await h.call('ta', 'getRoomSurprises', { tab: 'found' }, 9999999999999)
  assert.equal(history.items[0].text, found.text)
  assert.equal(history.items[0].canRead, true)
  assert.equal((await h.list('me', 'mine')).items[0].status, 'found')
  assert.equal((await h.list('me', 'found')).items.length, 0)
})

test('concurrent hide retries create one note and reject changed payloads under the same request', async () => {
  const h = harness()
  const payload = { requestId: 'same-hide' }
  const [a, b] = await Promise.all([h.hide('me', payload), h.hide('me', payload)])
  assert.deepEqual(a, b)
  assert.equal((await h.list()).items.length, 1)
  await assert.rejects(h.hide('me', { ...payload, text: '另一句话' }), { code: 'REQUEST_CONFLICT' })
  await assert.rejects(h.call('me', 'discoverSurprise', { requestId: 'same-hide', id: a.id, locationId: a.locationId }), { code: 'REQUEST_CONFLICT' })
  const otherAuthor = await h.hide('ta', payload)
  assert.notEqual(otherAuthor.id, a.id)
})

test('discover retries, including a new request, do not move the discovery time or duplicate history', async () => {
  const h = harness()
  const note = await h.hide()
  const payload = { id: note.id, locationId: note.locationId, requestId: 'find-once' }
  const first = await h.call('ta', 'discoverSurprise', payload, 2000)
  assert.deepEqual(await h.call('ta', 'discoverSurprise', payload, 3000), first)
  assert.deepEqual(await h.call('ta', 'discoverSurprise', { ...payload, requestId: 'find-again' }, 4000), first)
  await assert.rejects(h.call('ta', 'discoverSurprise', { ...payload, requestId: 'wrong-location', locationId: 'bedroom-pillow' }), { code: 'FORBIDDEN' })
  assert.equal((await h.list('ta', 'found')).items.length, 1)
})

test('room mutations roll back when command persistence fails and a later retry succeeds', async () => {
  const h = harness()
  h.fail('WorldCommands')
  await assert.rejects(h.hide('me', { requestId: 'retry-after-failure' }), /simulated database/)
  assert.deepEqual(h.rows, {})
  h.fail(null)
  const note = await h.hide('me', { requestId: 'retry-after-failure' })
  h.fail('WorldCommands')
  await assert.rejects(h.call('ta', 'discoverSurprise', { id: note.id, locationId: note.locationId, requestId: 'retry-discovery' }), /simulated database/)
  assert.equal((await h.list()).items[0].canRead, false)
  h.fail(null)
  assert.equal((await h.call('ta', 'discoverSurprise', { id: note.id, locationId: note.locationId, requestId: 'retry-discovery' })).canRead, true)
})

test('pagination returns every older note once despite timestamp ties, a removed anchor and new arrivals', async () => {
  const h = harness(), notes = []
  for (let i = 0; i < 47; i++) notes.push(await h.hide('me', { text: '纸条' + i }, 1000))
  const first = await h.list('ta', 'inbox', { limit: 9999 })
  assert.equal(first.items.length, 20)
  assert.deepEqual(first.items.map(note => note.text), Array(20).fill(undefined))
  await h.hide('me', { text: '分页过程中到来的新纸条' }, 1000)
  const anchor = first.items.at(-1)
  await h.call('ta', 'discoverSurprise', { id: anchor.id, locationId: anchor.locationId })
  const second = await h.list('ta', 'inbox', { cursor: first.nextCursor })
  const third = await h.list('ta', 'inbox', { cursor: second.nextCursor })
  assert.equal(second.items.length, 20)
  assert.equal(third.items.length, 7)
  assert.equal(third.nextCursor, null)
  const ids = [...first.items, ...second.items, ...third.items].map(note => note.id)
  assert.deepEqual(ids, notes.map(note => note.id).reverse())
  assert.equal(new Set(ids).size, 47)
  await assert.rejects(h.list('ta', 'found', { cursor: first.nextCursor }), { code: 'VALIDATION_ERROR' })
  await assert.rejects(h.list('me', 'inbox', { cursor: first.nextCursor }), { code: 'VALIDATION_ERROR' })
})

test('found history and author history both paginate beyond the first twenty entries', async () => {
  const h = harness()
  for (let i = 0; i < 23; i++) {
    const note = await h.hide('ta', { text: '保留的记录' + i })
    await h.call('me', 'discoverSurprise', { id: note.id, locationId: note.locationId })
  }
  for (const [role, tab] of [['me', 'found'], ['ta', 'mine']]) {
    const first = await h.list(role, tab)
    const second = await h.list(role, tab, { cursor: first.nextCursor })
    assert.equal(first.items.length, 20)
    assert.equal(second.items.length, 3)
    assert.equal(second.nextCursor, null)
    assert.equal(first.items[0].text, '保留的记录22')
    assert.equal(second.items.at(-1).text, '保留的记录0')
  }
})

test('input boundaries reject invalid locations, oversized text, malformed cursors and non-room ids', async () => {
  const h = harness()
  for (const patch of [
    { locationId: 'elsewhere' }, { locationId: null }, { hint: '' }, { hint: '提示'.repeat(41) },
    { text: ' ' }, { text: '字'.repeat(1001) }, { text: {} }, { requestId: '' }, { requestId: 'r'.repeat(129) },
  ]) await assert.rejects(h.hide('me', patch), { code: 'VALIDATION_ERROR' })
  const note = await h.hide('me', { hint: '猫'.repeat(80), text: '🐱'.repeat(1000), locationId: 'bedroom-drawer' })
  assert.equal([...note.text].length, 1000)
  for (const cursor of ['bad', 123, '', Buffer.from('["ta","inbox",-1]').toString('base64url')]) {
    await assert.rejects(h.list('ta', 'inbox', { cursor }), { code: 'VALIDATION_ERROR' })
  }
  await assert.rejects(h.list('ta', 'all'), { code: 'VALIDATION_ERROR' })
  await assert.rejects(h.call('ta', 'discoverSurprise', { id: 'home', locationId: 'entry-bowl' }), { code: 'VALIDATION_ERROR' })
  await assert.rejects(h.call('ta', 'discoverSurprise', { id: 'room-' + 'a'.repeat(32), locationId: 'entry-bowl' }), { code: 'NOT_FOUND' })
  assert.equal((await h.list('me', 'mine')).items.length, 1)
})
