const test = require('node:test')
const assert = require('node:assert/strict')
const { handle } = require('../cloudfunctions/coupleWorld')
const partners = require('../cloudfunctions/coupleWorld/partners.json')
test('media timer stays idle while storage is disabled and rejects forwarded user calls', async () => {
  const event = { Type: 'Timer', TriggerName: 'world-media-sweep' }
  const context = {}
  const cloud = { getWXContext: () => context }
  const previous = process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED
  try {
    delete process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED
    assert.deepEqual(await handle(cloud, event), {ok: true, data: {disabled: true}})
    assert.equal((await handle(cloud, {...event, httpMethod: 'POST'})).error.code, 'UNAUTHORIZED')
    context.FROM_OPENID = 'forwarded-user'
    assert.equal((await handle(cloud, event)).error.code, 'UNAUTHORIZED')
  } finally {
    if (previous !== undefined) process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED = previous
  }
})
test('memory pagination continues after a retracted anchor, including timestamp ties', async () => {
  const h = harness()
  const sources = new Map()
  for (let i = 0; i < 5; i++) {
    const letter = await h.call('me', 'saveLetter', {kind:'note', text:String(i), send:true})
    const memory = await h.call('me', 'saveMemory', {type:'letter', id:letter.data.id})
    sources.set(memory.data.id, letter.data.id)
    h.rows['WorldActivities/' + memory.data.id].createdAt = 1000
  }
  const expected = [...sources.keys()].sort().reverse()
  const first = (await h.call('ta', 'getMemories', {limit:2})).data
  await h.call('me','withdrawLetter',{id:sources.get(first.items[1].id),version:1})
  const next = (await h.call('ta','getMemories',{cursor:first.nextCursor,limit:5})).data
  assert.deepEqual(next.items.map(x=>x.id), expected.slice(2))
  assert.equal(next.nextCursor,null)
  assert.equal((await h.call('ta','getMemories',{cursor:'bad'})).ok,false)
})
function harness() {
  let rows = {},
    sequence = 0,
    chain = Promise.resolve(),
    failAt
  function store(state) {
    return {
      collection(col) {
        let matches = Object.entries(state)
          .filter(([k]) => k.startsWith(col + '/'))
          .map(([k, v]) => ({ ...v, _id: k.slice(col.length + 1) }))
        return {
          where(filter) {
            matches = matches.filter((r) =>
              Object.entries(filter).every(([k, v]) =>
                typeof v === 'function' ? v(r[k]) : r[k] === v,
              ),
            )
            return this
          },
          orderBy(k, dir) {
            matches.sort(
              (a, b) =>
                (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) *
                (dir === 'desc' ? -1 : 1),
            )
            return this
          },
          limit(n) {
            matches = matches.slice(0, n)
            return this
          },
          skip(n) {
            matches = matches.slice(n)
            return this
          },
          async get() {
            return { data: matches }
          },
          doc(id) {
            return {
              remove: async () => {
                delete state[col + '/' + id]
              },
              get: async () => ({
                data: structuredClone(state[col + '/' + id] || null),
              }),
              set: async ({ data }) => {
                if (col === failAt) throw Error('write failure')
                state[col + '/' + id] = structuredClone(data)
              },
            }
          },
        }
      },
    }
  }
  const db = {
    command: {
      lt: (n) => (v) => v < n,
      lte: (n) => (v) => v <= n,
      in: (arr) => (v) => arr.includes(v),
    },
    ...store(rows),
    runTransaction(fn) {
      const tx = chain.then(async () => {
        const copy = structuredClone(rows)
        const res = await fn(store(copy))
        Object.assign(rows, copy)
        return res
      })
      chain = tx.catch(() => {})
      return tx
    },
  }
  const storage = new Map()
  return {
    rows,
    storage,
    sweep() {
      return handle(
        {
          database: () => db,
          getWXContext: () => ({}),
          deleteFile: async ({ fileList }) => {
            fileList.forEach((id) => storage.delete(id))
            return { fileList: fileList.map(() => ({ status: 0 })) }
          },
        },
        { Type: 'Timer', TriggerName: 'world-media-sweep' },
      )
    },
    fail(col) {
      failAt = col
    },
    call(role, action, p = {}) {
      return handle(
        {
          getWXContext: () => ({
            OPENID: partners.find((x) => x.role === role)?.openId || 'other',
          }),
          database: () => db,
          uploadFile: async ({ cloudPath, fileContent }) => {
            const fileID = 'cloud://test.bucket/' + cloudPath
            storage.set(fileID, fileContent)
            return { fileID }
          },
          downloadFile: async ({ fileID }) => ({
            fileContent: storage.get(fileID),
          }),
        },
        { action, payload: { requestId: 'req' + ++sequence, ...p } },
      )
    },
  }
}
test('read receipts identify the viewed version and keep content version stable', async () => {
  const h = harness()
  const {
    data: { id },
  } = await h.call('me', 'saveLetter', { kind: 'note', text: 'hi', send: true })
  assert.equal(
    (await h.call('ta', 'markRead', { id, type: 'letter' })).ok,
    false,
  )
  assert.equal(
    (await h.call('ta', 'markRead', { id, type: 'letter', version: 1 })).data
      .version,
    1,
  )
  await h.call('me', 'replyActivity', { id, type: 'letter', text: 'new' })
  for (let i = 0; i < 50; i++)
    await h.call('me', 'replyActivity', { id, type: 'letter', text: String(i) })
  const page = (await h.call('ta', 'getActivity', { id, type: 'letter' })).data
  assert.equal(page.replies.length, 50)
  assert.equal(
    (
      await h.call('ta', 'getReplies', {
        id,
        type: 'letter',
        cursor: page.nextCursor,
      })
    ).data.items[0].text,
    'new',
  )
  assert.equal(
    (await h.call('ta', 'markRead', { id, type: 'letter', version: 1 })).ok,
    false,
  )
})
test('trusted identities and replay signatures protect writes and transactional events', async () => {
  const h = harness(),
    p = { title: 'Film', options: ['A', 'B'], requestId: 'fixed' }
  assert.equal(
    (await h.call('other', 'createDecision', p)).error.code,
    'UNAUTHORIZED',
  )
  h.fail('ActivityEvents')
  assert.equal((await h.call('me', 'createDecision', p)).ok, false)
  assert.deepEqual(h.rows, {})
  h.fail(null)
  const [a, b] = await Promise.all([
    h.call('me', 'createDecision', p),
    h.call('me', 'createDecision', p),
  ])
  assert.deepEqual(a, b)
  assert.equal(
    (await h.call('me', 'createDecision', { ...p, title: 'different' })).error
      .code,
    'REQUEST_CONFLICT',
  )
  const id = a.data.id
  assert.equal(
    (await h.call('ta', 'cancelActivity', { id, type: 'decision' })).ok,
    false,
  )
  const first = await h.call('me', 'answerDecision', {
    id,
    version: 1,
    choices: [0],
  })
  const hidden = await h.call('ta', 'getActivity', { id, type: 'decision' })
  assert.deepEqual(hidden.data.ownChoices, [])
  const answers = await Promise.all(
    [0, 1].map(() =>
      h.call('ta', 'answerDecision', {
        id,
        version: first.data.version,
        choices: [1],
      }),
    ),
  )
  assert.equal(answers.filter((x) => x.ok).length, 1)
  assert.equal(
    (await h.call('ta', 'getActivity', { id, type: 'decision' })).data.noMatch,
    true,
  )
})
test('relay restricts owner, private previews, reveal and withdrawn sources', async (t) => {
  const old = process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED
  t.after(() => {
    if (old === undefined)
      delete process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED
    else process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED = old
  })
  delete process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED
  const h = harness(),
    p = { kind: 'image', purpose: 'photo' }
  assert.equal(
    (await h.call('me', 'reserveMedia', p)).error.code,
    'MEDIA_UNAVAILABLE',
  )
  process.env.COUPLE_WORLD_PRIVATE_STORAGE_VERIFIED = 'true'
  process.env.COUPLE_WORLD_STORAGE_FILE_PREFIX = 'cloud://test.bucket/'
  const upload = { base64: '/9j/4A==', mimeType: 'image/jpeg' }
  const a = (await h.call('me', 'reserveMedia', p)).data.id
  assert.equal(
    (await h.call('ta', 'uploadMedia', { id: a, ...upload })).ok,
    false,
  )
  assert.equal(
    (await h.call('me', 'uploadMedia', { id: a, ...upload })).ok,
    true,
  )
  const {
    data: { id },
  } = await h.call('me', 'createPhoto', { theme: 'Sky', mediaId: a })
  assert.equal((await h.call('me', 'readMedia', { id: a })).ok, true)
  assert.equal((await h.call('ta', 'readMedia', { id: a })).ok, false)
  assert.ok(
    !JSON.stringify(
      await h.call('ta', 'getActivity', { type: 'photo', id }),
    ).includes(a),
  )
  const b = (await h.call('ta', 'reserveMedia', p)).data.id
  await h.call('ta', 'uploadMedia', { id: b, ...upload })
  assert.equal(
    (await h.call('ta', 'contributePhoto', { id, version: 1, mediaId: b })).ok,
    true,
  )
  assert.equal((await h.call('ta', 'readMedia', { id: a })).ok, true)
  const memory = await h.call('me', 'saveMemory', { type: 'photo', id })
  assert.ok(memory.ok)
  const paper = await h.call('ta', 'getWeeklyPaper', {})
  assert.deepEqual(paper.data.items[0].mediaIds, [a, b])
  await h.call('me', 'petCat')
  h.rows['RewardOrders/sticky'] = { status: 'pending', createdAt: 123 }
  const world = (await h.call('ta', 'getWorld')).data
  assert.equal(world.space.lastPetBy, 'me')
  assert.equal(world.space.orderSticky.id, 'sticky')
  assert.equal(world.space.memoryCount, 1)
  function expire() {
    Object.entries(h.rows)
      .filter(([k]) => k.startsWith('WorldMediaUploads/'))
      .forEach(([, v]) => {
        v.dueAt = 0
      })
  }
  expire()
  assert.equal((await h.sweep()).data.removed, 0)
  await h.call('me', 'withdrawPhoto', { id, version: 2 })
  expire()
  assert.equal((await h.sweep()).data.removed, 2)
  assert.equal(h.storage.size, 0)
  assert.equal((await h.call('ta', 'readMedia', { id: a })).ok, false)
})
test('retracting a source removes access to saved memory', async () => {
  const h = harness()
  const {
    data: { id },
  } = await h.call('me', 'saveLetter', {
    kind: 'note',
    text: 'secret',
    send: true,
  })
  const memory = await h.call('ta', 'saveMemory', { type: 'letter', id })
  assert.equal(
    (await h.call('ta', 'getActivity', { type: 'memory', id: memory.data.id }))
      .data.source.text,
    'secret',
  )
  await h.call('me', 'withdrawLetter', { id, version: 1 })
  assert.equal(
    (await h.call('ta', 'getActivity', { type: 'memory', id: memory.data.id }))
      .error.code,
    'NOT_FOUND',
  )
})

test('world summary distinguishes my missing response from waiting for the partner', async () => {
  const h = harness()
  const samples = [
    { id: 'photo-own', type: 'photo', status: 'pending', photos: { me: 'mine' } },
    { id: 'photo-empty', type: 'photo', status: 'pending', photos: {} },
    { id: 'photo-revealed', type: 'photo', status: 'revealed', photos: { me: 'mine', ta: 'theirs' } },
    { id: 'decision-own', type: 'decision', status: 'pending', answers: { me: [] }, options: ['a','b'] },
    { id: 'decision-canceled', type: 'decision', status: 'canceled', answers: {}, options: ['a','b'] },
  ]
  for (const row of samples) h.rows['WorldActivities/' + row.id] = {
    authorRole: 'me', createdAt: 1000, version: 1, readBy: [], hidden: [], ...row,
  }
  const mine = (await h.call('me', 'getWorld')).data.activities
  const theirs = (await h.call('ta', 'getWorld')).data.activities
  assert.deepEqual(Object.fromEntries(mine.map(row => [row.id, row.requiresMyResponse])), {
    'photo-own': false, 'photo-empty': true, 'photo-revealed': false,
    'decision-own': false, 'decision-canceled': false,
  })
  assert.equal(theirs.find(row => row.id === 'photo-own').requiresMyResponse, true)
  assert.equal(theirs.find(row => row.id === 'decision-own').requiresMyResponse, true)
})
